import { FFmpeg } from "@ffmpeg/ffmpeg";

/**
 * Junção das partes e conversão para MP4, no próprio navegador.
 *
 * As partes saem todas do mesmo gravador, com a mesma configuração, então
 * juntar é remultiplexar — copiar os fluxos para um contêiner novo, sem
 * recodificar. É barato, e foi o que tornou desnecessário um servidor.
 *
 * O núcleo é servido do próprio site (public/ffmpeg) em vez de uma CDN: evita
 * depender de terceiros em tempo de execução e funciona offline.
 */

const CORE_BASE = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/ffmpeg`;

let instance: FFmpeg | null = null;
let loading: Promise<FFmpeg> | null = null;

export interface FfmpegProgress {
  /** 0 a 1, quando o ffmpeg consegue estimar. */
  ratio: number;
}

/** Carrega o núcleo uma vez e reaproveita: são 32 MB de wasm. */
async function getFfmpeg(onLog?: (line: string) => void): Promise<FFmpeg> {
  if (instance) return instance;
  if (loading) return loading;

  loading = (async () => {
    const ffmpeg = new FFmpeg();
    if (onLog) ffmpeg.on("log", ({ message }) => onLog(message));
    await ffmpeg.load({
      coreURL: `${CORE_BASE}/ffmpeg-core.js`,
      wasmURL: `${CORE_BASE}/ffmpeg-core.wasm`,
    });
    instance = ffmpeg;
    return ffmpeg;
  })();

  return loading;
}

/** Descarrega o núcleo, liberando a memória depois de uma gravação longa. */
export function releaseFfmpeg(): void {
  instance?.terminate();
  instance = null;
  loading = null;
}

async function writeParts(ffmpeg: FFmpeg, parts: Blob[]): Promise<string[]> {
  const names: string[] = [];
  for (const [index, part] of parts.entries()) {
    const name = `part-${index}.webm`;
    ffmpeg.writeFile(name, new Uint8Array(await part.arrayBuffer()));
    names.push(name);
  }
  return names;
}

/**
 * O ffmpeg devolve a view sobre a memória do wasm, que o TypeScript não aceita
 * como parte de Blob. A cópia também protege o resultado de ser sobrescrito
 * pela próxima operação.
 */
function toBlob(data: unknown, type: string): Blob {
  const view = data as Uint8Array;
  return new Blob([new Uint8Array(view)], { type });
}

async function cleanup(ffmpeg: FFmpeg, names: string[]): Promise<void> {
  for (const name of names) {
    try {
      await ffmpeg.deleteFile(name);
    } catch {
      // Arquivo pode nem ter chegado a existir; não há o que limpar.
    }
  }
}

/**
 * Une as partes num único WebM contínuo, sem recodificar.
 * Uma parte só é devolvida como está, sem passar pelo ffmpeg.
 */
export async function joinParts(
  parts: Blob[],
  onProgress?: (progress: FfmpegProgress) => void,
): Promise<Blob> {
  if (parts.length === 0) throw new Error("Nada para juntar.");
  if (parts.length === 1) return parts[0]!;

  const ffmpeg = await getFfmpeg();
  const unsubscribe = onProgress
    ? ffmpeg.on("progress", ({ progress }) => onProgress({ ratio: progress }))
    : undefined;
  void unsubscribe;

  const names = await writeParts(ffmpeg, parts);
  // O demuxer `concat` lê a lista de um arquivo de texto.
  const listName = "parts.txt";
  const list = names.map((name) => `file '${name}'`).join("\n");
  await ffmpeg.writeFile(listName, new TextEncoder().encode(list));

  const outName = "joined.webm";
  await ffmpeg.exec([
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listName,
    "-c",
    "copy",
    outName,
  ]);

  const data = await ffmpeg.readFile(outName);
  await cleanup(ffmpeg, [...names, listName, outName]);
  return toBlob(data, "video/webm");
}

/**
 * Converte para MP4. O vídeo é copiado quando já está em H.264 — o gravador
 * prefere esse codec justamente por isso. O áudio vira AAC, porque Opus dentro
 * de MP4 quase não tem suporte nos players.
 */
export async function toMp4(
  source: Blob,
  onProgress?: (progress: FfmpegProgress) => void,
): Promise<Blob> {
  const ffmpeg = await getFfmpeg();
  if (onProgress) ffmpeg.on("progress", ({ progress }) => onProgress({ ratio: progress }));

  const inName = "input.webm";
  const outName = "output.mp4";
  await ffmpeg.writeFile(inName, new Uint8Array(await source.arrayBuffer()));

  try {
    // Caminho barato: copia o vídeo, recodifica só o áudio.
    await ffmpeg.exec(["-i", inName, "-c:v", "copy", "-c:a", "aac", outName]);
    const data = await ffmpeg.readFile(outName);
    await cleanup(ffmpeg, [inName, outName]);
    return toBlob(data, "video/mp4");
  } catch {
    // Gravado em VP8/VP9: não há como copiar, o vídeo precisa ser recodificado.
    await ffmpeg.exec([
      "-i",
      inName,
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "23",
      "-c:a",
      "aac",
      outName,
    ]);
    const data = await ffmpeg.readFile(outName);
    await cleanup(ffmpeg, [inName, outName]);
    return toBlob(data, "video/mp4");
  }
}

/** Extrai só o áudio, em WAV, para transcrição ou edição fora do estúdio. */
export async function toWav(
  source: Blob,
  onProgress?: (progress: FfmpegProgress) => void,
): Promise<Blob> {
  const ffmpeg = await getFfmpeg();
  if (onProgress) ffmpeg.on("progress", ({ progress }) => onProgress({ ratio: progress }));

  const inName = "input-audio.webm";
  const outName = "output.wav";
  await ffmpeg.writeFile(inName, new Uint8Array(await source.arrayBuffer()));
  await ffmpeg.exec(["-i", inName, "-vn", "-acodec", "pcm_s16le", outName]);

  const data = await ffmpeg.readFile(outName);
  await cleanup(ffmpeg, [inName, outName]);
  return toBlob(data, "audio/wav");
}
