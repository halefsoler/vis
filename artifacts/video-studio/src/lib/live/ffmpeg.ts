import { FFmpeg } from "@ffmpeg/ffmpeg";
import { toBlobURL } from "@ffmpeg/util";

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

/**
 * Últimas linhas do ffmpeg. O ouvinte só pode ser registrado uma vez, na
 * criação, mas o núcleo é reaproveitado entre operações — guardar num buffer
 * comum é o que faz a mensagem de erro chegar também da segunda chamada em
 * diante, e não só da primeira.
 */
const logBuffer: string[] = [];
const LOG_KEEP = 40;

/** Carrega o núcleo uma vez e reaproveita: são 32 MB de wasm. */
async function getFfmpeg(): Promise<FFmpeg> {
  if (instance) return instance;
  if (loading) return loading;

  loading = (async () => {
    const ffmpeg = new FFmpeg();
    ffmpeg.on("log", ({ message }) => {
      logBuffer.push(message);
      if (logBuffer.length > LOG_KEEP) logBuffer.shift();
    });
    // Baixamos o núcleo e o entregamos como blob. Passar a URL direta faz o
    // servidor de desenvolvimento tratar o arquivo como módulo dele e servir
    // outra coisa, e o worker morre com "failed to fetch dynamically imported
    // module". Como blob, o pipeline do bundler não entra no caminho.
    await ffmpeg.load({
      coreURL: await toBlobURL(`${CORE_BASE}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await toBlobURL(`${CORE_BASE}/ffmpeg-core.wasm`, "application/wasm"),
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
    // Sem o await, a escrita podia não ter terminado quando o exec começasse,
    // e o ffmpeg abria um arquivo incompleto.
    await ffmpeg.writeFile(name, new Uint8Array(await part.arrayBuffer()));
    names.push(name);
  }
  return names;
}

/**
 * `exec` devolve o código de saída em vez de lançar erro. Ignorá-lo era o que
 * transformava uma falha do ffmpeg num arquivo de zero byte entregue como se
 * fosse resultado bom.
 */
async function run(ffmpeg: FFmpeg, args: string[]): Promise<void> {
  const mark = logBuffer.length;
  const code = await ffmpeg.exec(args);
  if (code === 0) return;
  // Só as linhas desta execução, e só as que explicam alguma coisa: o ffmpeg
  // despeja muita informação de build antes de chegar ao erro.
  const relevant = logBuffer
    .slice(mark)
    .filter((line) => /error|invalid|does not contain|no such|failed/i.test(line));
  const detail = relevant.length ? relevant.slice(-3).join(" ") : logBuffer.slice(-3).join(" ");
  throw new Error(`ffmpeg falhou (código ${code}). ${detail}`.trim());
}

/** Lê o resultado exigindo que ele exista e tenha conteúdo. */
async function readOutput(ffmpeg: FFmpeg, name: string, type: string): Promise<Blob> {
  const blob = toBlob(await ffmpeg.readFile(name), type);
  if (blob.size === 0) throw new Error("O ffmpeg gerou um arquivo vazio.");
  return blob;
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
  if (onProgress) ffmpeg.on("progress", ({ progress }) => onProgress({ ratio: progress }));

  const names = await writeParts(ffmpeg, parts);
  // O demuxer `concat` lê a lista de um arquivo de texto.
  const listName = "parts.txt";
  const list = names.map((name) => `file '${name}'`).join("\n");
  await ffmpeg.writeFile(listName, new TextEncoder().encode(list));

  // O gravador prefere H.264, e o WebM não aceita esse codec — só VP8, VP9 e
  // AV1. Copiar os fluxos para um .webm falha ao escrever o cabeçalho. Com
  // H.264 o destino natural é MP4, onde a cópia do vídeo continua valendo; só
  // o áudio vira AAC, porque Opus em MP4 quase não tem suporte nos players.
  const isH264 = /h264|avc1/i.test(parts[0]!.type);
  const outName = isH264 ? "joined.mp4" : "joined.webm";
  const args = isH264
    ? ["-c:v", "copy", "-c:a", "aac"]
    : ["-c", "copy"];

  try {
    await run(ffmpeg, ["-f", "concat", "-safe", "0", "-i", listName, ...args, outName]);
    return await readOutput(ffmpeg, outName, isH264 ? "video/mp4" : "video/webm");
  } finally {
    await cleanup(ffmpeg, [...names, listName, outName]);
  }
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
    try {
      // Caminho barato: copia o vídeo, recodifica só o áudio.
      await run(ffmpeg, ["-i", inName, "-c:v", "copy", "-c:a", "aac", outName]);
      return await readOutput(ffmpeg, outName, "video/mp4");
    } catch {
      // Gravado em VP8/VP9: não há como copiar, o vídeo precisa ser recodificado.
      await run(ffmpeg, [
        "-i", inName,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
        "-c:a", "aac", "-y", outName,
      ]);
      return await readOutput(ffmpeg, outName, "video/mp4");
    }
  } finally {
    await cleanup(ffmpeg, [inName, outName]);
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
  try {
    await run(ffmpeg, ["-i", inName, "-vn", "-acodec", "pcm_s16le", outName]);
    return await readOutput(ffmpeg, outName, "audio/wav");
  } finally {
    await cleanup(ffmpeg, [inName, outName]);
  }
}
