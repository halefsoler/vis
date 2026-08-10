/**
 * Listagem de câmeras e microfones. Os rótulos só vêm preenchidos depois de
 * uma permissão concedida — por isso `primeDevicePermission` roda antes.
 */

import type { LiveSettings } from "./types";

export interface DeviceOption {
  deviceId: string;
  label: string;
  /** Câmera ou microfone de celular (Continuity Camera do iPhone, por exemplo). */
  isPhone?: boolean;
}

/**
 * O rótulo é o único sinal disponível na web. Além dos nomes que o macOS dá à
 * Continuity Camera, reconhecemos as câmeras virtuais que transformam um
 * celular em webcam: elas se apresentam com o nome do driver, não do aparelho.
 */
const PHONE_HINTS = /iphone|ipad|continuity|celular|phone|camo|epoccam|reincubate|droidcam|iriun/i;

/** Fones sem fio, cujo microfone passa pelo perfil de chamada do Bluetooth. */
const WIRELESS_HINTS = /airpods|bluetooth|beats|wh-|wf-|buds|headset|sem fio|wireless/i;

/** O microfone escolhido é de um fone sem fio? */
export function isWirelessMic(label: string): boolean {
  return WIRELESS_HINTS.test(label);
}

/**
 * Abre e fecha um stream só para o navegador liberar os rótulos dos aparelhos.
 *
 * Roda apenas quando os nomes ainda não estão disponíveis. Abrir a câmera à
 * toa é caro e arriscado: com a prévia já segurando uma câmera, um segundo
 * pedido concorrente pode derrubar a conexão da Continuity Camera do iPhone,
 * que some da lista quando isso acontece.
 */
export async function primeDevicePermission(): Promise<void> {
  const known = await navigator.mediaDevices.enumerateDevices();
  const hasLabels = known.some((d) => d.kind !== "audiooutput" && d.label !== "");
  if (hasLabels) return;

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: true,
    });
    stream.getTracks().forEach((t) => t.stop());
  } catch {
    // Sem permissão a lista ainda aparece, apenas sem os nomes.
  }
}

export async function listDevices(): Promise<{
  mics: DeviceOption[];
  cameras: DeviceOption[];
}> {
  const all = await navigator.mediaDevices.enumerateDevices();
  const pick = (kind: MediaDeviceKind, fallback: string): DeviceOption[] =>
    all
      .filter((d) => d.kind === kind && d.deviceId)
      .map((d, i) => ({
        deviceId: d.deviceId,
        label: d.label || `${fallback} ${i + 1}`,
        isPhone: PHONE_HINTS.test(d.label),
      }))
      // Celular primeiro: é a escolha deliberada de quem conectou o aparelho.
      .sort((a, b) => Number(b.isPhone) - Number(a.isPhone));

  return {
    mics: pick("audioinput", "Microfone"),
    cameras: pick("videoinput", "Câmera"),
  };
}

/**
 * Explica por que a câmera não abriu, em vez do erro cru do navegador.
 *
 * O caso mais comum com o iPhone é o Sidecar: o macOS lista a Continuity
 * Camera mesmo com o iPad em uso como segunda tela, mas recusa a conexão na
 * hora de abrir — e o navegador só reporta um erro genérico de hardware.
 */
export function describeCameraError(err: unknown, isPhone: boolean): string {
  const name = err instanceof DOMException ? err.name : "";

  if (name === "NotAllowedError") {
    return "Permissão da câmera negada. Libere o acesso nas configurações do navegador.";
  }
  if (name === "NotReadableError" || name === "AbortError") {
    return isPhone
      ? "O macOS recusou a conexão com o iPhone. Isso quase sempre é o Sidecar: enquanto o iPad estiver como segunda tela, a Continuity Camera fica bloqueada. Desconecte o iPad e tente de novo."
      : "A câmera está em uso por outro aplicativo. Feche quem estiver usando e tente de novo.";
  }
  if (name === "OverconstrainedError" || name === "NotFoundError") {
    return "Esta câmera não está mais disponível.";
  }
  return "Não foi possível abrir esta câmera.";
}

/**
 * Captura da tela. `audio: true` pede o áudio do sistema, mas no macOS o
 * Chrome só entrega esse áudio quando o usuário escolhe compartilhar uma aba —
 * compartilhando a tela inteira o pedido é ignorado silenciosamente.
 */
export async function captureScreen(withSystemAudio: boolean): Promise<MediaStream> {
  return navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: { ideal: 30 } },
    audio: withSystemAudio,
  });
}

/**
 * Um aparelho salvo de uma sessão anterior pode não estar mais conectado. Em
 * vez de falhar, caímos no padrão do sistema — perder a preferência é melhor
 * do que impedir a gravação.
 */
async function captureWithFallback(
  build: (deviceId: string | null) => MediaStreamConstraints,
  deviceId: string | null,
): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia(build(deviceId));
  } catch (err) {
    const missing =
      err instanceof DOMException &&
      (err.name === "OverconstrainedError" || err.name === "NotFoundError");
    if (!deviceId || !missing) throw err;
    return navigator.mediaDevices.getUserMedia(build(null));
  }
}

export async function captureCamera(deviceId: string | null): Promise<MediaStream> {
  return captureWithFallback(
    (id) => ({
      video: {
        ...(id ? { deviceId: { exact: id } } : {}),
        // Pedimos 1080p porque o rosto pode ocupar o quadro inteiro nos layouts
        // "somente o rosto" e no 9:16 dividido. `ideal` não é exigência: quem
        // só entrega 720p continua funcionando, apenas com menos resolução.
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    }),
    deviceId,
  );
}

/**
 * Tratamento de ruído do navegador. Vale lembrar que com fone Bluetooth o
 * macOS troca para um perfil de chamada, mono e de baixa taxa: o processamento
 * ajuda, mas não recupera a qualidade que o mesmo fone teria só como saída.
 */
export interface MicProcessing {
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
  /**
   * Captura crua, pedindo taxa e canais altos. É o processamento de voz do
   * navegador que faz o macOS abrir um fone Bluetooth no perfil de chamada;
   * sem ele, um fone com codec de banda larga pode entregar bem mais.
   */
  studio?: boolean;
}

export const DEFAULT_MIC_PROCESSING: MicProcessing = {
  noiseSuppression: true,
  echoCancellation: true,
  autoGainControl: true,
};

/**
 * Tradução das preferências do usuário para as restrições do navegador.
 * O modo estúdio desliga os três processamentos de uma vez: manter qualquer um
 * deles ligado já basta para o navegador escolher o caminho degradado.
 */
export function micProcessing(
  settings: Pick<LiveSettings, "noiseSuppression" | "studioMic">,
): MicProcessing {
  if (settings.studioMic) {
    return {
      noiseSuppression: false,
      echoCancellation: false,
      autoGainControl: false,
      studio: true,
    };
  }
  return {
    noiseSuppression: settings.noiseSuppression,
    echoCancellation: settings.noiseSuppression,
    autoGainControl: settings.noiseSuppression,
  };
}

export async function captureMic(
  deviceId: string | null,
  processing: MicProcessing = DEFAULT_MIC_PROCESSING,
): Promise<MediaStream> {
  return captureWithFallback(
    (id) => ({
      audio: {
        ...(id ? { deviceId: { exact: id } } : {}),
        echoCancellation: processing.echoCancellation,
        noiseSuppression: processing.noiseSuppression,
        autoGainControl: processing.autoGainControl,
        // `ideal`, nunca `exact`: um aparelho que só faz 16 kHz deve continuar
        // abrindo, apenas sem o ganho de qualidade.
        ...(processing.studio
          ? { sampleRate: { ideal: 48000 }, channelCount: { ideal: 2 } }
          : {}),
      },
      video: false,
    }),
    deviceId,
  );
}
