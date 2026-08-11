import { useEffect, useRef } from "react";

import { useCursor } from "@/components/cursor-provider";
import { LiveCompositor, type Rect } from "@/lib/live/compositor";
import {
  OUTPUT_HEIGHT,
  OUTPUT_WIDTH,
  type FaceStyle,
  type LiveSettings,
} from "@/lib/live/types";

interface CompositionPreviewProps {
  settings: LiveSettings;
  /** Câmera já aberta na preparação; a tela ainda não foi escolhida. */
  cameraStream: MediaStream | null;
}

/** Retângulo com cantos arredondados, sem depender de roundRect no caminho. */
function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.08);
  ctx.fill();
}

/**
 * Desenho no lugar da tela compartilhada: uma janela genérica, só para dar
 * escala e contraste ao rosto enquanto o usuário ajusta forma e tamanho.
 */
function drawMockScreen(ctx: CanvasRenderingContext2D, { x, y, w, h }: Rect): void {
  ctx.save();
  // Clara de propósito: a maioria das telas gravadas é clara, e é contra esse
  // fundo que o contorno do rosto precisa ser julgado.
  ctx.fillStyle = "#e7e7ea";
  ctx.fillRect(x, y, w, h);

  // Barra de janela.
  ctx.fillStyle = "#d4d4d8";
  ctx.fillRect(x, y, w, h * 0.07);
  ctx.fillStyle = "#a1a1aa";
  const dot = h * 0.014;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(x + w * 0.02 + i * dot * 3, y + h * 0.035, dot, 0, Math.PI * 2);
    ctx.fill();
  }

  // Blocos de conteúdo, para o rosto ter algo com que contrastar.
  ctx.fillStyle = "#cfcfd6";
  panel(ctx, x + w * 0.05, y + h * 0.16, w * 0.42, h * 0.3);
  panel(ctx, x + w * 0.52, y + h * 0.16, w * 0.43, h * 0.14);
  panel(ctx, x + w * 0.52, y + h * 0.34, w * 0.43, h * 0.12);
  panel(ctx, x + w * 0.05, y + h * 0.53, w * 0.9, h * 0.1);

  ctx.fillStyle = "#8a8a93";
  ctx.font = `${Math.round(h * 0.045)}px ui-sans-serif, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("sua tela aparece aqui", x + w / 2, y + h * 0.78);
  ctx.restore();
}

/**
 * Prévia da composição na tela de preparação: mostra o rosto exatamente onde e
 * como ele vai entrar no vídeo, reagindo na hora a forma, tamanho, lado e
 * formato de saída.
 */
export function CompositionPreview({ settings, cameraStream }: CompositionPreviewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const compositorRef = useRef<LiveCompositor | null>(null);
  const faceRef = useRef<FaceStyle>({
    shape: settings.faceShape,
    size: settings.faceSize,
    radius: settings.faceRadius,
    mode: settings.faceMode,
    side: settings.faceSide,
  });
  faceRef.current = {
    shape: settings.faceShape,
    size: settings.faceSize,
    radius: settings.faceRadius,
    mode: settings.faceMode,
    side: settings.faceSide,
  };

  // Mesma cor de ponteiro que a gravação vai usar na onda de áudio.
  const { color: accentColor } = useCursor();
  const accentRef = useRef(accentColor);
  accentRef.current = accentColor;

  useEffect(() => {
    const compositor = new LiveCompositor({
      getLayout: () => "screen-face",
      getFace: () => faceRef.current,
      width: OUTPUT_WIDTH,
      height: OUTPUT_HEIGHT,
      drawScreenFallback: drawMockScreen,
      getAccent: () => accentRef.current,
    });
    // O canvas vai direto para a página: aqui não há gravação, então não faz
    // sentido passar por captureStream e por um elemento de vídeo.
    compositor.canvas.style.cssText = "width:100%;height:100%;display:block;object-fit:contain";
    hostRef.current?.replaceChildren(compositor.canvas);
    compositor.start();
    compositorRef.current = compositor;

    return () => {
      compositor.stop();
      compositor.canvas.remove();
      compositorRef.current = null;
    };
  }, []);

  useEffect(() => {
    compositorRef.current?.setFaceStream(cameraStream);
  }, [cameraStream]);

  return (
    <div
      ref={hostRef}
      className="rounded-xl overflow-hidden border border-border bg-black w-full aspect-video"
    />
  );
}
