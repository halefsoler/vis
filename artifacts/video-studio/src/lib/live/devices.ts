/**
 * Listagem de câmeras e microfones. Os rótulos só vêm preenchidos depois de
 * uma permissão concedida — por isso `primeDevicePermission` roda antes.
 */

export interface DeviceOption {
  deviceId: string;
  label: string;
  /** Câmera ou microfone de celular (Continuity Camera do iPhone, por exemplo). */
  isPhone?: boolean;
}

/** O macOS nomeia o aparelho no rótulo; é o único sinal disponível na web. */
const PHONE_HINTS = /iphone|ipad|continuity|celular|phone/i;

/** Abre e fecha um stream só para o navegador liberar os rótulos dos aparelhos. */
export async function primeDevicePermission(): Promise<void> {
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
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    }),
    deviceId,
  );
}

export async function captureMic(deviceId: string | null): Promise<MediaStream> {
  return captureWithFallback(
    (id) => ({
      audio: {
        ...(id ? { deviceId: { exact: id } } : {}),
        echoCancellation: true,
        noiseSuppression: true,
      },
      video: false,
    }),
    deviceId,
  );
}
