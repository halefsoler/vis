/** Layouts que a gravação pode assumir e alternar ao vivo. */
export type LayoutMode = "screen" | "screen-face" | "face" | "audio";

/** Recorte aplicado ao rosto quando ele aparece junto da tela. */
export type FaceShape = "oval" | "square" | "portrait";

/**
 * Como o rosto convive com a tela. "overlay" é o quadro sobreposto num canto;
 * "split" divide o quadro em duas partes, disponível só no 9:16.
 */
export type FaceMode = "overlay" | "split";

/** Lado do quadro onde o rosto fica, tanto sobreposto quanto dividido. */
export type FaceSide = "left" | "right";

/** A gravação sai sempre em 16:9. O 9:16 existe só como forma do rosto. */
export const OUTPUT_WIDTH = 1920;
export const OUTPUT_HEIGHT = 1080;

export const LAYOUTS: { value: LayoutMode; label: string; hint: string }[] = [
  { value: "screen", label: "Somente a tela", hint: "Nenhuma câmera no quadro" },
  { value: "screen-face", label: "Tela + rosto", hint: "Câmera sobreposta à tela" },
  { value: "face", label: "Somente o rosto", hint: "Câmera ocupando o quadro" },
  { value: "audio", label: "Somente o áudio", hint: "Fundo preto com a onda da sua voz" },
];

export const FACE_SHAPES: { value: FaceShape; label: string }[] = [
  { value: "oval", label: "Oval" },
  { value: "square", label: "Quadrado" },
  { value: "portrait", label: "9:16" },
];

/** Limites do tamanho do rosto sobreposto, em fração da largura do quadro. */
export const FACE_SIZE_MIN = 0.1;
export const FACE_SIZE_MAX = 0.5;

/** Combinação de teclas escolhida pelo usuário. */
export interface ShortcutBinding {
  /** Valor de `KeyboardEvent.key`, ex.: "1", "F1", "a". */
  key: string;
  ctrl?: boolean;
  meta?: boolean;
  alt?: boolean;
  shift?: boolean;
}

/** Um dos três slots de atalho, ligado a uma combinação e a um layout. */
export interface ShortcutSlot extends ShortcutBinding {
  layout: LayoutMode;
}

export const DEFAULT_SHORTCUTS: ShortcutSlot[] = [
  { key: "1", layout: "screen" },
  { key: "2", layout: "screen-face" },
  { key: "3", layout: "face" },
  { key: "4", layout: "audio" },
];

/** Rótulo curto da combinação, no padrão do teclado do Mac. */
export function formatShortcut(binding: ShortcutBinding): string {
  const parts: string[] = [];
  if (binding.ctrl) parts.push("⌃");
  if (binding.alt) parts.push("⌥");
  if (binding.shift) parts.push("⇧");
  if (binding.meta) parts.push("⌘");
  parts.push(binding.key === " " ? "Espaço" : binding.key.toUpperCase());
  return parts.join("");
}

/** O evento corresponde exatamente a esta combinação? */
export function matchesShortcut(
  binding: ShortcutBinding,
  event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">,
): boolean {
  return (
    event.key.toLowerCase() === binding.key.toLowerCase() &&
    event.ctrlKey === !!binding.ctrl &&
    event.metaKey === !!binding.meta &&
    event.altKey === !!binding.alt &&
    event.shiftKey === !!binding.shift
  );
}

/** Tempo de pressão da tecla para a troca valer, em milissegundos. */
export const DEFAULT_HOLD_MS = 2000;

/** Teto da barra de tempo de pressão. */
export const MAX_HOLD_MS = 5000;

export interface LiveSettings {
  micDeviceId: string | null;
  cameraDeviceId: string | null;
  micEnabled: boolean;
  /** Tratamento de ruído do navegador, aplicado ao abrir o microfone. */
  noiseSuppression: boolean;
  /**
   * Captura crua, em taxa alta e sem processamento de voz. Existe por causa do
   * Bluetooth: é o processamento que prende o macOS ao perfil de chamada.
   */
  studioMic: boolean;
  systemAudioEnabled: boolean;
  faceShape: FaceShape;
  /** Largura do rosto sobreposto, em fração da largura do quadro. */
  faceSize: number;
  /** Arredondamento do quadrado: 0 é canto vivo, 100 vira círculo. */
  faceRadius: number;
  /** Sobreposto ou dividindo o quadro. "split" só vale no 9:16. */
  faceMode: FaceMode;
  faceSide: FaceSide;
  shortcuts: ShortcutSlot[];
  holdMs: number;
}

/** O que o compositor precisa saber para desenhar o rosto. */
export interface FaceStyle {
  shape: FaceShape;
  size: number;
  radius: number;
  mode: FaceMode;
  side: FaceSide;
}

export const DEFAULT_SETTINGS: LiveSettings = {
  micDeviceId: null,
  cameraDeviceId: null,
  micEnabled: true,
  noiseSuppression: true,
  // Desligado por padrão: sem cancelamento de eco, gravar com o som saindo por
  // caixas devolve o áudio do sistema para dentro do microfone.
  studioMic: false,
  systemAudioEnabled: true,
  faceShape: "square",
  faceSize: 0.22,
  faceRadius: 18,
  faceMode: "overlay",
  faceSide: "right",
  shortcuts: DEFAULT_SHORTCUTS,
  holdMs: DEFAULT_HOLD_MS,
};

/** Marca o instante em que um layout entrou no ar, para o resumo pós-gravação. */
export interface LayoutCut {
  layout: LayoutMode;
  /** Segundos desde o início da gravação. */
  atSec: number;
}
