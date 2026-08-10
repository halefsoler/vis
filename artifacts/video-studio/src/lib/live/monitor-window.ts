import { FACE_SHAPES, FACE_SIZE_MAX, FACE_SIZE_MIN, LAYOUTS, formatShortcut } from "./types";
import type { FaceMode, FaceShape, FaceSide, FaceStyle, LayoutMode, ShortcutSlot } from "./types";

export interface MonitorScriptItem {
  id: string;
  text: string;
  done: boolean;
}

/** Tudo que a janela estendida mostra além da imagem composta. */
export interface MonitorState {
  recording: boolean;
  paused: boolean;
  elapsedSec: number;
  layout: LayoutMode;
  shortcuts: ShortcutSlot[];
  holdKey: string | null;
  holdProgress: number;
  face: FaceStyle;
  micOn: boolean;
  systemOn: boolean;
  systemAvailable: boolean;
  sourceLabel: string | null;
  script: MonitorScriptItem[];
  /** Encerrando a gravação: desabilita os controles enquanto fecha os arquivos. */
  finishing: boolean;
  micDeviceId: string | null;
  cameraDeviceId: string | null;
  mics: { deviceId: string; label: string }[];
  cameras: { deviceId: string; label: string }[];
}

/** O que a janela pode acionar de volta na aba principal. */
export interface MonitorActions {
  onPickLayout: (layout: LayoutMode) => void;
  onFaceChange: (changes: Partial<FaceStyle>) => void;
  onToggleMic: () => void;
  onToggleSystemAudio: () => void;
  onToggleScriptItem: (id: string) => void;
  onStartRecording: () => void;
  onTogglePause: () => void;
  onFinish: () => void;
  onClosePreview: () => void;
  onPickMic: (deviceId: string | null) => void;
  onPickCamera: (deviceId: string | null) => void;
}

function formatClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const ACTIVE = "#22c55e";
const BORDER = "#3f3f46";

/** Container do painel dentro da janela, ao lado do container do React. */
const HOST_ID = "vis-live-monitor-root";

/** Quantas barras formam cada medidor de volume. */
const METER_BARS = 14;

/** Botão de alternância, no visual da aba principal. */
function styleToggle(el: HTMLElement, active: boolean): void {
  el.style.borderColor = active ? ACTIVE : BORDER;
  el.style.background = active ? ACTIVE : "transparent";
  el.style.color = active ? "#09090b" : "#fafafa";
}

/**
 * Janela solta com o quadro composto e os controles de acompanhamento, para
 * arrastar até o segundo monitor. Como é aberta por `window.open` na mesma
 * origem, dá para entregar o MediaStream direto ao `<video>` dela — um stream
 * não atravessa `postMessage` — e ligar os controles direto no estado da aba.
 */
export class MonitorWindow {
  private win: Window | null = null;
  private doc: Document | null = null;
  private actions: MonitorActions | null = null;

  private video: HTMLVideoElement | null = null;
  private clock: HTMLElement | null = null;
  private dot: HTMLElement | null = null;
  private slots: HTMLElement | null = null;
  private source: HTMLElement | null = null;
  private idleNote: HTMLElement | null = null;
  private banner: HTMLElement | null = null;
  private recordButton: HTMLButtonElement | null = null;
  private pauseButton: HTMLButtonElement | null = null;
  private finishButton: HTMLButtonElement | null = null;
  private closeButton: HTMLButtonElement | null = null;
  private micSelect: HTMLSelectElement | null = null;
  private cameraSelect: HTMLSelectElement | null = null;
  /** A janela só está utilizável depois que o documento carregou e montamos. */
  private built = false;

  // Controles do painel: montados uma vez, sincronizados a cada atualização.
  private shapeButtons = new Map<FaceShape, HTMLButtonElement>();
  private modeRow: HTMLElement | null = null;
  private modeButtons = new Map<FaceMode, HTMLButtonElement>();
  private sideButtons = new Map<FaceSide, HTMLButtonElement>();
  private radiusRow: HTMLElement | null = null;
  private radiusInput: HTMLInputElement | null = null;
  private radiusValue: HTMLElement | null = null;
  private sizeRow: HTMLElement | null = null;
  private sizeInput: HTMLInputElement | null = null;
  private sizeValue: HTMLElement | null = null;
  private sideLabel: HTMLElement | null = null;
  private micButton: HTMLButtonElement | null = null;
  private systemButton: HTMLButtonElement | null = null;
  private systemNote: HTMLElement | null = null;
  private micBars: { row: HTMLElement; bars: HTMLElement[]; note: HTMLElement } | null = null;
  private systemBars: { row: HTMLElement; bars: HTMLElement[]; note: HTMLElement } | null = null;
  private scriptTitle: HTMLElement | null = null;
  private scriptHost: HTMLElement | null = null;
  private scriptSignature = "";
  /** Enquanto uma barra está sendo arrastada, não sobrescrevemos o valor. */
  private dragging: HTMLInputElement | null = null;

  get isOpen(): boolean {
    return this.win !== null && !this.win.closed;
  }

  /**
   * O painel ainda está de pé naquela janela? Se o usuário recarregou a página,
   * o documento foi trocado e os elementos que guardamos ficaram órfãos —
   * mandar sinal para eles não mostraria nada.
   */
  private get isUsable(): boolean {
    return (
      this.isOpen &&
      this.built &&
      this.doc === this.win?.document &&
      this.video?.isConnected === true
    );
  }

  /**
   * Endereço da janela. Página estática, não uma rota do app: a janela só
   * precisa de uma casca para receber o painel injetado, e carregar o estúdio
   * inteiro aqui traria tema, react-query e a fila de upload sem necessidade.
   */
  static get url(): string {
    const base = import.meta.env.BASE_URL.replace(/\/$/, "");
    return `${window.location.origin}${base}/live-monitor.html`;
  }

  /**
   * Abre a janela ou, se ela já estiver de pé, apenas troca o sinal. Recarregar
   * uma janela que o usuário já posicionou no segundo monitor seria hostil, e
   * ainda piscaria a imagem no meio de uma gravação.
   */
  open(stream: MediaStream, state: MonitorState, actions: MonitorActions): boolean {
    this.actions = actions;

    if (this.isUsable) {
      this.setStream(stream);
      this.update(state);
      this.win?.focus();
      return true;
    }

    const win = window.open(MonitorWindow.url, "vis-live-monitor", "width=1440,height=900");
    if (!win) return false;

    this.win = win;
    this.built = false;

    // A janela abre numa URL real, então o documento chega depois.
    if (win.document.readyState === "complete") {
      this.build(win, stream, state);
    } else {
      win.addEventListener("load", () => this.build(win, stream, state), { once: true });
    }
    return true;
  }

  private build(win: Window, stream: MediaStream, state: MonitorState): void {
    if (win.closed) return;
    this.doc = win.document;
    const doc = win.document;

    doc.title = "VIS Live — prévia";

    // Esconde o aviso da casca e remove um painel anterior, se a janela
    // estiver sendo reaproveitada.
    const placeholder = doc.getElementById("vis-monitor-placeholder");
    if (placeholder) placeholder.style.display = "none";
    doc.getElementById(HOST_ID)?.remove();

    const host = doc.createElement("div");
    host.id = HOST_ID;
    host.style.cssText =
      "position:fixed;inset:0;z-index:2147483647;background:#09090b;color:#fafafa;font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;display:flex;flex-direction:column;overflow:hidden";
    doc.body.style.margin = "0";
    doc.body.append(host);

    this.banner = this.el(
      "div",
      "flex:0 0 auto;display:none;padding:10px 12px;background:#18181b;border-bottom:1px solid #27272a;font-size:13px;color:#a1a1aa;line-height:1.4",
    );

    const top = doc.createElement("div");
    top.style.cssText =
      "display:flex;align-items:stretch;gap:8px;padding:10px;border-bottom:1px solid #27272a;flex:0 0 auto";

    const status = doc.createElement("div");
    status.style.cssText =
      "display:flex;align-items:center;gap:8px;padding:0 14px;border-radius:10px;background:#18181b";
    const dot = doc.createElement("span");
    dot.style.cssText = "width:10px;height:10px;border-radius:999px;background:#71717a";
    const clock = doc.createElement("span");
    clock.style.cssText =
      "font:600 20px/1 ui-monospace,SFMono-Regular,monospace;font-variant-numeric:tabular-nums";
    status.append(dot, clock);

    const slots = doc.createElement("div");
    slots.style.cssText = "display:flex;gap:8px;flex:1";
    top.append(status, slots);

    const body = doc.createElement("div");
    body.style.cssText = "flex:1;display:flex;min-height:0";

    const stage = doc.createElement("div");
    stage.style.cssText = "flex:1;min-width:0;display:flex;flex-direction:column;background:#000";

    const video = doc.createElement("video");
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    video.style.cssText = "flex:1;min-height:0;width:100%;object-fit:contain;display:block";

    const source = doc.createElement("div");
    source.style.cssText =
      "flex:0 0 auto;padding:8px 12px;font-size:12px;color:#a1a1aa;background:#09090b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis";

    // Controles de gravação: a janela precisa bastar por si, sem obrigar a
    // voltar para a aba principal no meio de uma gravação.
    const transport = this.el(
      "div",
      "flex:0 0 auto;display:flex;gap:8px;padding:10px 12px;background:#09090b;border-top:1px solid #18181b",
    );
    this.recordButton = this.actionButton("Gravar", () => this.actions?.onStartRecording());
    this.pauseButton = this.actionButton("Pausar", () => this.actions?.onTogglePause());
    this.finishButton = this.actionButton("Encerrar", () => this.actions?.onFinish());
    this.closeButton = this.actionButton("Fechar prévia", () => this.actions?.onClosePreview());
    transport.append(
      this.recordButton,
      this.pauseButton,
      this.finishButton,
      this.closeButton,
    );

    stage.append(video, source, transport);

    const side = doc.createElement("div");
    side.style.cssText =
      "flex:0 0 320px;border-left:1px solid #27272a;padding:12px;overflow-y:auto;display:flex;flex-direction:column;gap:12px";

    body.append(stage, side);
    host.append(this.banner, top, body);

    this.video = video;
    this.clock = clock;
    this.dot = dot;
    this.slots = slots;
    this.source = source;

    this.idleNote = this.el(
      "div",
      "position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(9,9,11,.92);text-align:center;padding:24px;font-size:14px;color:#a1a1aa;line-height:1.5",
    );
    stage.style.position = "relative";
    stage.append(this.idleNote);

    this.buildSide(side);
    this.built = true;
    this.update(state);
    void video.play().catch(() => {});
  }

  /**
   * A gravação acabou ou a prévia foi fechada, mas a janela continua onde o
   * usuário a colocou. Só o sinal some.
   */
  markIdle(message: string): void {
    if (!this.isUsable) return;
    if (this.video) this.video.srcObject = null;
    if (this.idleNote) {
      this.idleNote.textContent = message;
      this.idleNote.style.display = "flex";
    }
    this.setLevels(null, null);
  }

  setStream(stream: MediaStream): void {
    if (!this.video) return;
    this.video.srcObject = stream;
    if (this.idleNote) this.idleNote.style.display = "none";
    void this.video.play().catch(() => {});
  }

  // --- Construção do painel ---

  private el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    css: string,
    text?: string,
  ): HTMLElementTagNameMap[K] {
    const node = this.doc!.createElement(tag);
    node.style.cssText = css;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  private block(title: string): { box: HTMLElement; label: HTMLElement } {
    const box = this.el(
      "div",
      "border:1px solid #27272a;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:10px",
    );
    const label = this.el(
      "div",
      "font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#a1a1aa",
      title,
    );
    box.append(label);
    return { box, label };
  }

  /** Botão de ação, mais destacado que os de alternância. */
  private actionButton(text: string, onClick: () => void): HTMLButtonElement {
    const btn = this.el(
      "button",
      "padding:8px 16px;border-radius:8px;border:1px solid #3f3f46;background:transparent;color:#fafafa;font-size:14px;cursor:pointer;font-family:inherit",
      text,
    );
    btn.addEventListener("click", onClick);
    return btn;
  }

  /** Lista de aparelhos, com a opção de padrão do sistema no topo. */
  private deviceSelect(
    fallbackLabel: string,
    onPick: (deviceId: string | null) => void,
  ): HTMLSelectElement {
    const select = this.el(
      "select",
      "width:100%;padding:6px 8px;border-radius:8px;border:1px solid #3f3f46;background:#18181b;color:#fafafa;font-size:13px;font-family:inherit;cursor:pointer",
    ) as HTMLSelectElement;
    select.dataset.fallback = fallbackLabel;
    select.addEventListener("change", () => onPick(select.value || null));
    return select;
  }

  /** Repovoa um seletor só quando a lista mudou, para não perder a seleção. */
  private syncDeviceSelect(
    select: HTMLSelectElement | null,
    devices: { deviceId: string; label: string }[],
    current: string | null,
  ): void {
    if (!select) return;
    const signature = devices.map((d) => d.deviceId).join("|");
    if (select.dataset.signature !== signature) {
      select.dataset.signature = signature;
      select.replaceChildren();
      const fallback = this.doc!.createElement("option");
      fallback.value = "";
      fallback.textContent = select.dataset.fallback ?? "Padrão do sistema";
      select.append(fallback);
      for (const device of devices) {
        const option = this.doc!.createElement("option");
        option.value = device.deviceId;
        option.textContent = device.label;
        select.append(option);
      }
    }
    select.value = current ?? "";
  }

  private toggleButton(text: string, onClick: () => void): HTMLButtonElement {
    const btn = this.el(
      "button",
      "flex:1;padding:6px 8px;border-radius:8px;border:1px solid #3f3f46;background:transparent;color:#fafafa;font-size:13px;cursor:pointer;font-family:inherit",
      text,
    );
    btn.addEventListener("click", onClick);
    return btn;
  }

  /** Barra com rótulo e valor, já ligada ao callback. */
  private slider(
    label: string,
    min: number,
    max: number,
    onInput: (value: number) => void,
  ): { row: HTMLElement; input: HTMLInputElement; value: HTMLElement } {
    const row = this.el("div", "display:flex;flex-direction:column;gap:6px");
    const head = this.el("div", "display:flex;justify-content:space-between;align-items:center");
    const name = this.el("span", "font-size:12px;color:#d4d4d8", label);
    const value = this.el("span", "font-size:12px;color:#a1a1aa;font-family:ui-monospace,monospace");
    head.append(name, value);

    const input = this.el("input", "width:100%;accent-color:#22c55e;cursor:pointer") as HTMLInputElement;
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = "1";
    input.addEventListener("input", () => onInput(Number(input.value)));
    // Enquanto o dedo está na barra, `update` não pode reescrever o valor.
    input.addEventListener("pointerdown", () => (this.dragging = input));
    this.doc!.addEventListener("pointerup", () => {
      if (this.dragging === input) this.dragging = null;
    });

    row.append(head, input);
    return { row, input, value };
  }

  /** Barras de volume de uma fonte, com aviso quando ela não existe. */
  private meter(): { row: HTMLElement; bars: HTMLElement[]; note: HTMLElement } {
    const row = this.el("div", "display:flex;flex-direction:column;align-items:center;gap:3px");
    const track = this.el("div", "display:flex;align-items:flex-end;gap:3px;height:16px");
    const bars: HTMLElement[] = [];
    for (let i = 0; i < METER_BARS; i++) {
      const bar = this.el(
        "span",
        `width:3px;border-radius:999px;background:#3f3f46;height:${40 + (i / METER_BARS) * 60}%`,
      );
      bars.push(bar);
      track.append(bar);
    }
    const note = this.el("span", "font-size:10px;color:#71717a;text-align:center;line-height:1.2");
    row.append(track, note);
    return { row, bars, note };
  }

  /** Pinta as barras conforme o volume, ou avisa que a fonte não existe. */
  private paintMeter(
    meter: { bars: HTMLElement[]; note: HTMLElement } | null,
    level: number | null,
    absentNote: string,
  ): void {
    if (!meter) return;
    if (level === null) {
      meter.bars.forEach((b) => (b.style.background = "#27272a"));
      meter.note.textContent = absentNote;
      meter.note.style.color = "#f59e0b";
      return;
    }
    const active = Math.round(level * METER_BARS);
    meter.bars.forEach((bar, i) => {
      bar.style.background =
        i < active ? (i > METER_BARS * 0.8 ? "#f59e0b" : ACTIVE) : "#3f3f46";
    });
    meter.note.textContent = active > 0 ? "captando" : "sem som";
    meter.note.style.color = active > 0 ? "#71717a" : "#a1a1aa";
  }

  /** Chamado em alta frequência: só toca nas barras, nada mais. */
  setLevels(mic: number | null, system: number | null): void {
    if (!this.isOpen) return;
    this.paintMeter(this.micBars, mic, "sem microfone");
    this.paintMeter(this.systemBars, system, "não veio desta fonte");
  }

  private buildSide(side: HTMLElement): void {
    const act = this.actions!;

    // Rosto.
    const face = this.block("Rosto");
    const shapeRow = this.el("div", "display:flex;gap:6px");
    for (const shape of FACE_SHAPES) {
      const btn = this.toggleButton(shape.label, () =>
        act.onFaceChange({ shape: shape.value }),
      );
      this.shapeButtons.set(shape.value, btn);
      shapeRow.append(btn);
    }
    face.box.append(shapeRow);

    const radius = this.slider("Arredondar", 0, 100, (v) => act.onFaceChange({ radius: v }));
    this.radiusRow = radius.row;
    this.radiusInput = radius.input;
    this.radiusValue = radius.value;
    face.box.append(radius.row);

    this.modeRow = this.el("div", "display:flex;gap:6px");
    const modes: { value: FaceMode; label: string }[] = [
      { value: "overlay", label: "Sobreposto" },
      { value: "split", label: "Tela dividida" },
    ];
    for (const mode of modes) {
      const btn = this.toggleButton(mode.label, () => act.onFaceChange({ mode: mode.value }));
      this.modeButtons.set(mode.value, btn);
      this.modeRow.append(btn);
    }
    face.box.append(this.modeRow);

    const size = this.slider(
      "Tamanho",
      Math.round(FACE_SIZE_MIN * 100),
      Math.round(FACE_SIZE_MAX * 100),
      (v) => act.onFaceChange({ size: v / 100 }),
    );
    this.sizeRow = size.row;
    this.sizeInput = size.input;
    this.sizeValue = size.value;
    face.box.append(size.row);

    const sideWrap = this.el("div", "display:flex;flex-direction:column;gap:6px");
    this.sideLabel = this.el("span", "font-size:12px;color:#d4d4d8", "Canto do rosto");
    const sideRow = this.el("div", "display:flex;gap:6px");
    const sides: { value: FaceSide; label: string }[] = [
      { value: "left", label: "Esquerda" },
      { value: "right", label: "Direita" },
    ];
    for (const s of sides) {
      const btn = this.toggleButton(s.label, () => act.onFaceChange({ side: s.value }));
      this.sideButtons.set(s.value, btn);
      sideRow.append(btn);
    }
    sideWrap.append(this.sideLabel, sideRow);
    face.box.append(sideWrap);
    side.append(face.box);

    // Áudio.
    // Entradas: trocar de microfone ou câmera sem voltar para a aba.
    const inputs = this.block("Entradas");
    this.micSelect = this.deviceSelect("Microfone padrão", (id) =>
      this.actions?.onPickMic(id),
    );
    this.cameraSelect = this.deviceSelect("Câmera padrão", (id) =>
      this.actions?.onPickCamera(id),
    );
    const inputsHint = this.el(
      "div",
      "font-size:11px;color:#71717a;line-height:1.4",
      "Pode trocar durante a gravação: a faixa gravada não é interrompida.",
    );
    inputs.box.append(this.micSelect, this.cameraSelect, inputsHint);
    side.append(inputs.box);

    // Duas colunas com a barra acima do botão: ocupa menos altura e deixa as
    // duas fontes comparáveis de relance.
    const audio = this.block("Áudio");
    const columns = this.el("div", "display:flex;gap:8px");

    const column = (button: HTMLButtonElement, meter: ReturnType<typeof this.meter>) => {
      const col = this.el("div", "flex:1;min-width:0;display:flex;flex-direction:column;gap:6px");
      col.append(meter.row, button);
      return col;
    };

    this.micButton = this.toggleButton("Microfone", act.onToggleMic);
    this.micBars = this.meter();
    this.systemButton = this.toggleButton("Sistema", act.onToggleSystemAudio);
    this.systemBars = this.meter();

    columns.append(
      column(this.micButton, this.micBars),
      column(this.systemButton, this.systemBars),
    );

    this.systemNote = this.el("div", "font-size:11px;color:#f59e0b;line-height:1.4;display:none");
    audio.box.append(columns, this.systemNote);
    side.append(audio.box);

    // Roteiro.
    const script = this.block("Roteiro");
    this.scriptTitle = script.label;
    this.scriptHost = this.el("div", "display:flex;flex-direction:column;gap:6px");
    script.box.append(this.scriptHost);
    side.append(script.box);
  }

  // --- Sincronização ---

  private syncFace(state: MonitorState): void {
    const { face } = state;
    for (const [shape, btn] of this.shapeButtons) styleToggle(btn, face.shape === shape);
    for (const [mode, btn] of this.modeButtons) styleToggle(btn, face.mode === mode);
    for (const [s, btn] of this.sideButtons) styleToggle(btn, face.side === s);

    const isSplit = face.shape === "portrait" && face.mode === "split";

    if (this.radiusRow) this.radiusRow.style.display = face.shape === "square" ? "flex" : "none";
    if (this.radiusInput && this.dragging !== this.radiusInput) {
      this.radiusInput.value = String(Math.round(face.radius));
    }
    if (this.radiusValue) this.radiusValue.textContent = `${Math.round(face.radius)}%`;

    if (this.modeRow) this.modeRow.style.display = face.shape === "portrait" ? "flex" : "none";

    if (this.sizeRow) this.sizeRow.style.display = isSplit ? "none" : "flex";
    if (this.sizeInput && this.dragging !== this.sizeInput) {
      this.sizeInput.value = String(Math.round(face.size * 100));
    }
    if (this.sizeValue) {
      this.sizeValue.textContent = `${Math.round(face.size * 100)}% da largura`;
    }

    if (this.sideLabel) {
      this.sideLabel.textContent = isSplit ? "Lado do rosto" : "Canto do rosto";
    }
  }

  private syncScript(state: MonitorState): void {
    if (!this.scriptHost || !this.scriptTitle) return;

    const done = state.script.filter((i) => i.done).length;
    this.scriptTitle.textContent = state.script.length
      ? `Roteiro (${done}/${state.script.length})`
      : "Roteiro";

    // Só remonta quando a lista muda: marcar um item não recria os outros.
    const signature = state.script.map((i) => `${i.id}:${i.text}:${i.done}`).join("|");
    if (signature === this.scriptSignature) return;
    this.scriptSignature = signature;

    this.scriptHost.replaceChildren();
    if (state.script.length === 0) {
      this.scriptHost.append(this.el("div", "font-size:13px;color:#71717a", "Sem itens."));
      return;
    }

    for (const item of state.script) {
      const row = this.el(
        "button",
        "display:flex;align-items:flex-start;gap:8px;font-size:14px;background:transparent;border:0;color:inherit;text-align:left;cursor:pointer;padding:2px 0;font-family:inherit",
      );
      const mark = this.el(
        "span",
        `flex:0 0 auto;color:${item.done ? ACTIVE : "#52525b"}`,
        item.done ? "✓" : "○",
      );
      // textContent: o roteiro é texto do usuário, nunca HTML.
      const text = this.el(
        "span",
        item.done
          ? "color:#71717a;text-decoration:line-through;line-height:1.35"
          : "line-height:1.35",
        item.text,
      );
      row.addEventListener("click", () => this.actions?.onToggleScriptItem(item.id));
      row.append(mark, text);
      this.scriptHost.append(row);
    }
  }

  update(state: MonitorState): void {
    if (!this.isOpen || !this.doc) return;
    const doc = this.doc;

    if (this.dot) {
      this.dot.style.background = state.recording
        ? state.paused
          ? "#71717a"
          : "#ef4444"
        : "#3f3f46";
    }
    if (this.clock) {
      this.clock.textContent = state.recording
        ? `${formatClock(state.elapsedSec)}${state.paused ? "  pausado" : ""}`
        : "Prévia";
      this.clock.style.color = state.recording ? "#fafafa" : "#a1a1aa";
    }
    if (this.source) {
      this.source.textContent = state.sourceLabel ? `Fonte: ${state.sourceLabel}` : "";
    }

    if (this.slots) {
      this.slots.replaceChildren();
      for (const slot of state.shortcuts) {
        const meta = LAYOUTS.find((l) => l.value === slot.layout);
        const active = state.layout === slot.layout;
        const label = formatShortcut(slot);
        const holding = state.holdKey === label;

        const chip = doc.createElement("button");
        chip.style.cssText = `position:relative;flex:1;overflow:hidden;border-radius:10px;padding:8px 12px;text-align:left;cursor:pointer;font-family:inherit;color:#fafafa;border:1px solid ${
          active ? ACTIVE : "#27272a"
        };background:${active ? "rgba(34,197,94,.12)" : "transparent"}`;
        chip.addEventListener("click", () => this.actions?.onPickLayout(slot.layout));

        if (holding) {
          const fill = this.el(
            "span",
            `position:absolute;inset:0 auto 0 0;width:${state.holdProgress * 100}%;background:rgba(34,197,94,.25)`,
          );
          chip.append(fill);
        }

        const row = this.el("div", "position:relative;display:flex;align-items:center;gap:10px");
        const key = this.el(
          "span",
          "flex:0 0 auto;min-width:26px;padding:0 5px;height:26px;border-radius:6px;border:1px solid #3f3f46;background:#18181b;display:flex;align-items:center;justify-content:center;font:600 13px ui-monospace,monospace",
          label,
        );
        const text = this.el("div", "min-width:0");
        const name = this.el(
          "div",
          "font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis",
          meta?.label ?? slot.layout,
        );
        const hint = this.el(
          "div",
          "font-size:11px;color:#a1a1aa",
          active ? "no ar agora" : "segure para trocar",
        );
        text.append(name, hint);
        row.append(key, text);
        chip.append(row);
        this.slots.append(chip);
      }
    }

    // Aviso e transporte: o que aparece depende de estar gravando ou não.
    if (this.banner) {
      this.banner.style.display = state.recording ? "none" : "block";
      this.banner.textContent =
        "Prévia aberta. Nada está sendo gravado — teste as trocas de layout e aperte Gravar quando estiver do jeito que você quer.";
    }

    const show = (el: HTMLElement | null, visible: boolean) => {
      if (el) el.style.display = visible ? "block" : "none";
    };
    show(this.recordButton, !state.recording);
    show(this.closeButton, !state.recording);
    show(this.pauseButton, state.recording);
    show(this.finishButton, state.recording);

    if (this.recordButton) {
      this.recordButton.style.background = ACTIVE;
      this.recordButton.style.borderColor = ACTIVE;
      this.recordButton.style.color = "#09090b";
    }
    if (this.pauseButton) {
      this.pauseButton.textContent = state.paused ? "Retomar" : "Pausar";
    }
    if (this.finishButton) {
      this.finishButton.textContent = state.finishing ? "Encerrando..." : "Encerrar";
      this.finishButton.disabled = state.finishing;
      this.finishButton.style.borderColor = "#ef4444";
      this.finishButton.style.color = state.finishing ? "#71717a" : "#ef4444";
      this.finishButton.style.cursor = state.finishing ? "not-allowed" : "pointer";
    }

    this.syncDeviceSelect(this.micSelect, state.mics, state.micDeviceId);
    this.syncDeviceSelect(this.cameraSelect, state.cameras, state.cameraDeviceId);

    this.syncFace(state);

    if (this.micButton) styleToggle(this.micButton, state.micOn);
    if (this.systemButton) {
      const on = state.systemOn && state.systemAvailable;
      styleToggle(this.systemButton, on);
      this.systemButton.disabled = !state.systemAvailable;
      this.systemButton.style.opacity = state.systemAvailable ? "1" : ".5";
      this.systemButton.style.cursor = state.systemAvailable ? "pointer" : "not-allowed";
    }
    if (this.systemNote) {
      this.systemNote.style.display = state.systemAvailable ? "none" : "block";
      this.systemNote.textContent =
        "Indisponível nesta fonte. No macOS o áudio do sistema só vem em compartilhamento de aba.";
    }

    this.syncScript(state);
  }

  close(): void {
    if (this.isOpen) this.win?.close();
    this.win = null;
    this.doc = null;
    this.actions = null;
    this.video = null;
    this.clock = null;
    this.dot = null;
    this.slots = null;
    this.source = null;
    this.idleNote = null;
    this.banner = null;
    this.recordButton = null;
    this.pauseButton = null;
    this.finishButton = null;
    this.closeButton = null;
    this.micSelect = null;
    this.cameraSelect = null;
    this.built = false;
    this.shapeButtons.clear();
    this.modeButtons.clear();
    this.sideButtons.clear();
    this.modeRow = null;
    this.radiusRow = null;
    this.radiusInput = null;
    this.radiusValue = null;
    this.sizeRow = null;
    this.sizeInput = null;
    this.sizeValue = null;
    this.sideLabel = null;
    this.micButton = null;
    this.systemButton = null;
    this.systemNote = null;
    this.micBars = null;
    this.systemBars = null;
    this.scriptTitle = null;
    this.scriptHost = null;
    this.scriptSignature = "";
    this.dragging = null;
  }
}
