import { useState } from "react";
import { Download, FileAudio, Film, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { toMp4, toWav } from "@/lib/live/ffmpeg";

interface DownloadConvertedProps {
  source: Blob;
  /** Nome do arquivo, sem extensão. */
  baseName: string;
}

function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // Revogar tarde demais vaza; cedo demais cancela o download.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/**
 * Conversão sob demanda para MP4 e WAV. Roda no navegador, então o primeiro
 * uso carrega o núcleo do ffmpeg — por isso o estado de carregamento é
 * explícito em vez de um botão que parece travado.
 */
export function DownloadConverted({ source, baseName }: DownloadConvertedProps) {
  const [busy, setBusy] = useState<"mp4" | "wav" | null>(null);
  const [ratio, setRatio] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: "mp4" | "wav") => {
    setBusy(kind);
    setRatio(0);
    setError(null);
    try {
      const convert = kind === "mp4" ? toMp4 : toWav;
      const blob = await convert(source, (p) => setRatio(p.ratio));
      saveBlob(blob, `${baseName}.${kind}`);
    } catch {
      setError(
        kind === "mp4"
          ? "Não foi possível converter para MP4."
          : "Não foi possível extrair o áudio.",
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          className="flex-1 gap-2"
          disabled={busy !== null}
          onClick={() => void run("mp4")}
        >
          {busy === "mp4" ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Film className="w-3.5 h-3.5" />
          )}
          MP4
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="flex-1 gap-2"
          disabled={busy !== null}
          onClick={() => void run("wav")}
        >
          {busy === "wav" ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <FileAudio className="w-3.5 h-3.5" />
          )}
          WAV
        </Button>
      </div>

      {busy && (
        <div className="space-y-1">
          <div className="h-1 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full bg-primary transition-[width]"
              style={{ width: `${Math.round(ratio * 100)}%` }}
            />
          </div>
          <p className="text-[10px] text-muted-foreground">
            {ratio > 0
              ? `Convertendo... ${Math.round(ratio * 100)}%`
              : "Carregando o conversor (só na primeira vez)..."}
          </p>
        </div>
      )}

      {error && <p className="text-[10px] text-amber-500 leading-snug">{error}</p>}
    </div>
  );
}

export { saveBlob, Download };
