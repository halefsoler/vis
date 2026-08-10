import { OUTPUT_HEIGHT, OUTPUT_WIDTH } from "./types";
import type { FaceStyle, LayoutMode } from "./types";

/**
 * Desenha tela e câmera num único canvas, quadro a quadro, obedecendo ao
 * layout que estiver ativo no momento. É esse canvas que o MediaRecorder
 * grava — então as transições já saem queimadas no arquivo, sem pós-edição.
 */

const FACE_MARGIN = 32;

const TARGET_FPS = 30;

/**
 * O relógio do compositor mora num worker de propósito. O navegador congela
 * requestAnimationFrame (e estrangula setInterval) quando a aba fica oculta —
 * e trocar de aba no meio de uma demonstração é o uso normal desta tela. Sem
 * isto, a gravação congelaria no último quadro visível.
 */
const TICKER_SOURCE = `
let id = null;
onmessage = (e) => {
  clearInterval(id);
  if (e.data.interval) id = setInterval(() => postMessage(0), e.data.interval);
};
`;

function createTicker(intervalMs: number, onTick: () => void): () => void {
  const url = URL.createObjectURL(new Blob([TICKER_SOURCE], { type: "text/javascript" }));
  const worker = new Worker(url);
  worker.onmessage = onTick;
  worker.postMessage({ interval: intervalMs });
  return () => {
    worker.terminate();
    URL.revokeObjectURL(url);
  };
}

export interface CompositorOptions {
  /** Layout do quadro. Fixo no gravador do vídeo completo, dinâmico no editado. */
  getLayout: () => LayoutMode;
  getFace: () => FaceStyle;
  width?: number;
  height?: number;
  /**
   * Desenho no lugar da tela enquanto não há captura. Usado na preparação,
   * onde o compartilhamento ainda não foi escolhido mas o usuário já precisa
   * ver como o rosto se posiciona.
   */
  drawScreenFallback?: (ctx: CanvasRenderingContext2D, rect: Rect) => void;
  /** Amostras do microfone para o layout de áudio. Null quando não há som. */
  getWaveform?: () => Float32Array | null;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Recorte de um vídeo preservando proporção (equivalente ao object-fit: cover). */
function coverRect(
  videoW: number,
  videoH: number,
  boxW: number,
  boxH: number,
): { sx: number; sy: number; sw: number; sh: number } {
  if (!videoW || !videoH) return { sx: 0, sy: 0, sw: 1, sh: 1 };
  const videoRatio = videoW / videoH;
  const boxRatio = boxW / boxH;
  if (videoRatio > boxRatio) {
    // Vídeo mais largo que a caixa: corta as laterais.
    const sw = videoH * boxRatio;
    return { sx: (videoW - sw) / 2, sy: 0, sw, sh: videoH };
  }
  const sh = videoW / boxRatio;
  return { sx: 0, sy: (videoH - sh) / 2, sw: videoW, sh };
}

/**
 * Encaixa o vídeo inteiro dentro da caixa, centralizado (equivalente ao
 * object-fit: contain). É o que a tela capturada exige: recortar esconderia
 * parte do que está sendo mostrado.
 */
function containRect(videoW: number, videoH: number, box: Rect): Rect {
  if (!videoW || !videoH) return box;
  const scale = Math.min(box.w / videoW, box.h / videoH);
  const w = videoW * scale;
  const h = videoH * scale;
  return {
    x: box.x + (box.w - w) / 2,
    y: box.y + (box.h - h) / 2,
    w,
    h,
  };
}

/** Traça o caminho do rosto na forma escolhida. Não recorta nem preenche. */
function facePath(
  ctx: CanvasRenderingContext2D,
  face: FaceStyle,
  { x, y, w, h }: Rect,
): void {
  ctx.beginPath();
  if (face.shape === "oval") {
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    return;
  }
  if (face.shape === "portrait") {
    // No 9:16 o arredondamento é discreto: a moldura é o próprio formato.
    ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.06);
    return;
  }
  // Quadrado: 0 é canto vivo, 100 chega ao círculo.
  const radius = (Math.min(w, h) / 2) * (face.radius / 100);
  ctx.roundRect(x, y, w, h, radius);
}

/** Caixa do rosto sobreposto, respeitando tamanho, formato e lado. */
function overlayBox(face: FaceStyle, width: number, height: number): Rect {
  const w = width * face.size;
  const h = face.shape === "portrait" ? (w * 16) / 9 : face.shape === "oval" ? w : (w * 3) / 4;
  // Um 9:16 grande estouraria a altura do quadro: a caixa encolhe junto.
  const maxH = height - FACE_MARGIN * 2;
  const scale = h > maxH ? maxH / h : 1;
  const finalW = w * scale;
  const finalH = h * scale;
  return {
    x: face.side === "left" ? FACE_MARGIN : width - finalW - FACE_MARGIN,
    y: height - finalH - FACE_MARGIN,
    w: finalW,
    h: finalH,
  };
}

/**
 * Quadro dividido em dois. Num quadro horizontal viram duas colunas, com o
 * rosto ocupando a coluna 9:16; num quadro vertical viram duas faixas
 * empilhadas, porque colunas ficariam estreitas demais para a tela.
 */
function splitBoxes(
  face: FaceStyle,
  width: number,
  height: number,
): { faceRect: Rect; screenRect: Rect } {
  if (height > width) {
    // Vertical: "esquerda" vira em cima, "direita" vira embaixo.
    const faceH = height / 2;
    const faceY = face.side === "left" ? 0 : height - faceH;
    const screenY = face.side === "left" ? faceH : 0;
    return {
      faceRect: { x: 0, y: faceY, w: width, h: faceH },
      screenRect: { x: 0, y: screenY, w: width, h: height - faceH },
    };
  }
  // A coluna do rosto nasce do 9:16 e nunca passa da metade do quadro.
  const faceW = Math.min((height * 9) / 16, width / 2);
  const faceX = face.side === "left" ? 0 : width - faceW;
  const screenX = face.side === "left" ? faceW : 0;
  return {
    faceRect: { x: faceX, y: 0, w: faceW, h: height },
    screenRect: { x: screenX, y: 0, w: width - faceW, h: height },
  };
}

export class LiveCompositor {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly options: CompositorOptions;
  private readonly hidden: HTMLDivElement;
  private readonly screenVideo: HTMLVideoElement;
  private readonly faceVideo: HTMLVideoElement;
  private stopTicker: (() => void) | null = null;

  constructor(options: CompositorOptions) {
    this.options = options;
    this.hidden = document.createElement("div");
    document.body.append(this.hidden);
    this.canvas = document.createElement("canvas");
    this.canvas.width = options.width ?? OUTPUT_WIDTH;
    this.canvas.height = options.height ?? OUTPUT_HEIGHT;

    const ctx = this.canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas 2D indisponível neste navegador.");
    this.ctx = ctx;
    // Câmeras de celular costumam entregar 720p, e o rosto pode ocupar o quadro
    // inteiro em 1080p. A interpolação de melhor qualidade suaviza essa
    // ampliação em vez de deixá-la serrilhada.
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = "high";

    this.screenVideo = this.makeVideo();
    this.faceVideo = this.makeVideo();
  }

  /**
   * O elemento precisa estar no documento para o Chrome decodificar quadros de
   * forma confiável. Fora dele, o navegador pode tratar o vídeo como invisível
   * e nunca produzir imagem — o compositor então desenha um retângulo vazio.
   * Fica escondido num canto, sem ocupar espaço nem aparecer para o usuário.
   */
  private makeVideo(): HTMLVideoElement {
    const el = document.createElement("video");
    el.muted = true;
    el.playsInline = true;
    el.autoplay = true;
    el.style.cssText =
      "position:fixed;left:-10000px;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
    this.hidden.append(el);
    return el;
  }

  setScreenStream(stream: MediaStream | null): void {
    this.screenVideo.srcObject = stream;
    if (stream) void this.screenVideo.play().catch(() => {});
  }

  setFaceStream(stream: MediaStream | null): void {
    this.faceVideo.srcObject = stream;
    if (stream) void this.faceVideo.play().catch(() => {});
  }

  start(): void {
    if (this.stopTicker) return;
    // Primeiro quadro imediato: sem ele a prévia fica preta por um instante.
    this.draw();
    this.stopTicker = createTicker(1000 / TARGET_FPS, () => this.draw());
  }

  stop(): void {
    this.stopTicker?.();
    this.stopTicker = null;
    // Solta os elementos escondidos junto com o compositor.
    this.screenVideo.srcObject = null;
    this.faceVideo.srcObject = null;
    this.hidden.remove();
  }

  /** Stream do quadro composto, pronto para o MediaRecorder ou para um preview. */
  captureStream(fps = TARGET_FPS): MediaStream {
    return this.canvas.captureStream(fps);
  }

  private drawCover(video: HTMLVideoElement, { x, y, w, h }: Rect): void {
    if (!video.videoWidth) return;
    const { sx, sy, sw, sh } = coverRect(video.videoWidth, video.videoHeight, w, h);
    this.ctx.drawImage(video, sx, sy, sw, sh, x, y, w, h);
  }

  /**
   * Rosto, ou o motivo de ele não estar aí. Um retângulo preto silencioso faz
   * o usuário achar que o layout quebrou, quando o que faltou foi a câmera.
   */
  private drawFace(rect: Rect): void {
    if (this.faceVideo.videoWidth) {
      this.drawCover(this.faceVideo, rect);
      return;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = "#18181b";
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.fillStyle = "#71717a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `${Math.round(Math.min(rect.w, rect.h) * 0.07)}px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillText(
      this.faceVideo.srcObject ? "aguardando a câmera" : "sem câmera",
      rect.x + rect.w / 2,
      rect.y + rect.h / 2,
    );
    ctx.restore();
  }

  /**
   * Tela capturada ou, na falta dela, o desenho de apoio da preparação.
   * Sempre por encaixe, nunca por recorte: perder a borda de uma janela que
   * está sendo demonstrada é pior do que ter faixas pretas em volta.
   */
  private drawScreen(rect: Rect): void {
    const video = this.screenVideo;
    if (!video.videoWidth) {
      this.options.drawScreenFallback?.(this.ctx, rect);
      return;
    }
    const fit = containRect(video.videoWidth, video.videoHeight, rect);
    this.ctx.drawImage(video, fit.x, fit.y, fit.w, fit.h);
  }

  /**
   * Layout de áudio: fundo preto e uma única linha reagindo à voz. Sem grade,
   * sem moldura, sem texto — a intenção é que a atenção vá para o que se diz.
   */
  private drawWaveform({ x, y, w, h }: Rect): void {
    const ctx = this.ctx;
    const samples = this.options.getWaveform?.() ?? null;
    const midY = y + h / 2;
    // Amplitude generosa: a fala normal ocupa pouco do intervalo bruto.
    const amplitude = h * 0.3;
    const points = 240;

    ctx.beginPath();
    for (let i = 0; i <= points; i++) {
      const px = x + (i / points) * w;
      let value = 0;
      if (samples && samples.length) {
        // Média de uma fatia: suaviza o traço sem perder o formato da onda.
        const from = Math.floor((i / points) * samples.length);
        const to = Math.min(samples.length, Math.floor(((i + 1) / points) * samples.length) + 1);
        let sum = 0;
        for (let s = from; s < to; s++) sum += samples[s]!;
        value = sum / Math.max(1, to - from);
      }
      const py = midY - value * amplitude;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }

    ctx.strokeStyle = "#fafafa";
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();
  }

  private draw(): void {
    const { width, height } = this.canvas;
    const layout = this.options.getLayout();
    const face = this.options.getFace();
    const full: Rect = { x: 0, y: 0, w: width, h: height };

    this.ctx.fillStyle = "#0a0a0a";
    this.ctx.fillRect(0, 0, width, height);

    if (layout === "audio") {
      this.drawWaveform(full);
      return;
    }

    if (layout === "face") {
      this.drawFace(full);
      return;
    }

    const hasFace =
      layout === "screen-face" &&
      (this.faceVideo.videoWidth > 0 || this.faceVideo.srcObject !== null);
    const isSplit = hasFace && face.shape === "portrait" && face.mode === "split";

    if (isSplit) {
      const { faceRect, screenRect } = splitBoxes(face, width, height);
      this.drawScreen(screenRect);
      this.drawFace(faceRect);
      return;
    }

    this.drawScreen(full);
    if (!hasFace) return;

    const box = overlayBox(face, width, height);

    this.ctx.save();
    facePath(this.ctx, face, box);
    this.ctx.clip();
    this.drawFace(box);
    this.ctx.restore();

    // Contorno sutil para o rosto não se perder em fundos claros da tela.
    // Fora do clip, senão metade da linha seria cortada pela própria forma.
    facePath(this.ctx, face, box);
    this.ctx.strokeStyle = "rgba(255,255,255,0.28)";
    this.ctx.lineWidth = 3;
    this.ctx.stroke();
  }
}
