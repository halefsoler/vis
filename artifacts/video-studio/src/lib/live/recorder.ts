/**
 * Mixagem de áudio e gravação simultânea dos dois arquivos.
 *
 * O microfone e o áudio do sistema entram num AudioContext, cada um com seu
 * próprio ganho — é assim que os botões de mudo funcionam sem interromper a
 * gravação. A saída mixada é clonada para os dois MediaRecorders.
 */

/** Ordem de preferência: H.264 gera um MP4 mais barato de transcodificar. */
const MIME_CANDIDATES = [
  'video/webm;codecs="h264,opus"',
  'video/webm;codecs="vp9,opus"',
  'video/webm;codecs="vp8,opus"',
  "video/webm",
];

export function pickMimeType(): string {
  for (const type of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

/** Medidor de uma fonte: analisador mais o buffer que ele preenche. */
interface SourceMeter {
  analyser: AnalyserNode;
  buffer: Float32Array<ArrayBuffer>;
}

export class AudioMixer {
  private readonly context: AudioContext;
  private readonly destination: MediaStreamAudioDestinationNode;
  private micGain: GainNode | null = null;
  private systemGain: GainNode | null = null;
  private micMeter: SourceMeter | null = null;
  private systemMeter: SourceMeter | null = null;

  constructor() {
    this.context = new AudioContext();
    this.destination = this.context.createMediaStreamDestination();
  }

  /** Faixa única com o resultado da mixagem. */
  get track(): MediaStreamTrack | null {
    return this.destination.stream.getAudioTracks()[0] ?? null;
  }

  private connect(
    stream: MediaStream,
    enabled: boolean,
  ): { gain: GainNode; meter: SourceMeter } | null {
    if (stream.getAudioTracks().length === 0) return null;
    const source = this.context.createMediaStreamSource(stream);

    const gain = this.context.createGain();
    gain.gain.value = enabled ? 1 : 0;
    source.connect(gain);
    gain.connect(this.destination);

    // O medidor sai da fonte, antes do ganho: assim ele mostra que a fonte
    // está produzindo som mesmo quando o usuário a deixou muda.
    const analyser = this.context.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);

    return { gain, meter: { analyser, buffer: new Float32Array(analyser.fftSize) } };
  }

  setMicStream(stream: MediaStream | null, enabled: boolean): void {
    this.micGain?.disconnect();
    const connected = stream ? this.connect(stream, enabled) : null;
    this.micGain = connected?.gain ?? null;
    this.micMeter = connected?.meter ?? null;
  }

  setSystemStream(stream: MediaStream | null, enabled: boolean): void {
    this.systemGain?.disconnect();
    const connected = stream ? this.connect(stream, enabled) : null;
    this.systemGain = connected?.gain ?? null;
    this.systemMeter = connected?.meter ?? null;
  }

  /**
   * Amostras cruas do microfone, para desenhar a onda no layout de áudio.
   * O buffer é reaproveitado a cada leitura: use e descarte no mesmo quadro.
   */
  waveform(): Float32Array | null {
    if (!this.micMeter) return null;
    this.micMeter.analyser.getFloatTimeDomainData(this.micMeter.buffer);
    return this.micMeter.buffer;
  }

  /** Volume atual de cada fonte, de 0 a 1. Null quando a fonte não existe. */
  levels(): { mic: number | null; system: number | null } {
    const read = (meter: SourceMeter | null): number | null => {
      if (!meter) return null;
      meter.analyser.getFloatTimeDomainData(meter.buffer);
      let sum = 0;
      for (let i = 0; i < meter.buffer.length; i++) {
        sum += meter.buffer[i]! * meter.buffer[i]!;
      }
      // Mesma escala do medidor da preparação, para os dois combinarem.
      return Math.min(1, Math.sqrt(sum / meter.buffer.length) * 6);
    };
    return { mic: read(this.micMeter), system: read(this.systemMeter) };
  }

  /** Há mesmo áudio do sistema? No macOS o pedido pode voltar vazio. */
  get hasSystemAudio(): boolean {
    return this.systemGain !== null;
  }

  setMicEnabled(enabled: boolean): void {
    if (this.micGain) this.micGain.gain.value = enabled ? 1 : 0;
  }

  setSystemEnabled(enabled: boolean): void {
    if (this.systemGain) this.systemGain.gain.value = enabled ? 1 : 0;
  }

  async resume(): Promise<void> {
    if (this.context.state === "suspended") await this.context.resume();
  }

  close(): void {
    void this.context.close().catch(() => {});
  }
}

/** Um MediaRecorder e os pedaços que ele já produziu. */
export class TrackRecorder {
  private readonly recorder: MediaRecorder;
  private readonly chunks: Blob[] = [];
  readonly mimeType: string;

  constructor(stream: MediaStream, mimeType: string) {
    this.mimeType = mimeType || "video/webm";
    this.recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
  }

  start(): void {
    // Fatias de 1s: se a aba cair, o que já foi gravado não se perde inteiro.
    this.recorder.start(1000);
  }

  pause(): void {
    if (this.recorder.state === "recording") this.recorder.pause();
  }

  resume(): void {
    if (this.recorder.state === "paused") this.recorder.resume();
  }

  stop(): Promise<Blob> {
    return new Promise((resolve) => {
      if (this.recorder.state === "inactive") {
        resolve(new Blob(this.chunks, { type: this.mimeType }));
        return;
      }
      this.recorder.onstop = () =>
        resolve(new Blob(this.chunks, { type: this.mimeType }));
      this.recorder.stop();
    });
  }
}
