import { useEffect, useMemo, useState } from "react";
import { Download, RotateCcw, Scissors, Video } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LiveScript, type ScriptItem } from "@/components/live/live-script";
import { LAYOUTS, type LayoutCut } from "@/lib/live/types";

export interface LiveTakeSummary {
  edited: Blob;
  full: Blob;
  durationSec: number;
  cuts: LayoutCut[];
}

interface LiveResultProps {
  take: LiveTakeSummary;
  script: ScriptItem[];
  onScriptChange: (items: ScriptItem[]) => void;
  onDiscard: () => void;
  onExport: (blob: Blob, title: string, durationSec: number) => void;
}

function formatClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function formatSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
}

/** URL de objeto que é revogada quando o blob muda ou o componente sai. */
function useBlobUrl(blob: Blob): string {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return url;
}

function TakeCard({
  title,
  hint,
  blob,
  durationSec,
  fileName,
  onExport,
}: {
  title: string;
  hint: string;
  blob: Blob;
  durationSec: number;
  fileName: string;
  onExport: () => void;
}) {
  const url = useBlobUrl(blob);
  return (
    <div className="rounded-xl border border-border overflow-hidden">
      <video src={url} controls className="w-full aspect-video bg-black" />
      <div className="p-3 space-y-2">
        <div>
          <p className="text-sm font-medium">{title}</p>
          <p className="text-[11px] text-muted-foreground leading-snug">{hint}</p>
        </div>
        <p className="text-[11px] font-mono text-muted-foreground">
          {formatClock(durationSec)} · {formatSize(blob.size)} · WebM
        </p>
        <div className="flex gap-2">
          <Button size="sm" className="flex-1 gap-2" onClick={onExport}>
            <Video className="w-3.5 h-3.5" />
            Criar projeto
          </Button>
          <Button size="sm" variant="outline" className="gap-2" asChild>
            <a href={url} download={fileName}>
              <Download className="w-3.5 h-3.5" />
              Baixar
            </a>
          </Button>
        </div>
      </div>
    </div>
  );
}

export function LiveResult({
  take,
  script,
  onScriptChange,
  onDiscard,
  onExport,
}: LiveResultProps) {
  const [title, setTitle] = useState("Gravação Live");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Gravação concluída</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {formatClock(take.durationSec)} gravados com {take.cuts.length} troca
            {take.cuts.length === 1 ? "" : "s"} de layout.
          </p>
        </div>
        <Button variant="ghost" className="gap-2" onClick={onDiscard}>
          <RotateCcw className="w-4 h-4" />
          Descartar e gravar de novo
        </Button>
      </div>

      <div className="max-w-sm space-y-1.5">
        <Label className="text-sm">Nome do projeto</Label>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <TakeCard
          title="Vídeo editado"
          hint="Com as trocas de layout aplicadas, do jeito que você conduziu."
          blob={take.edited}
          durationSec={take.durationSec}
          fileName={`${title} - editado.webm`}
          onExport={() => onExport(take.edited, title, take.durationSec)}
        />
        <TakeCard
          title="Vídeo completo"
          hint="Tela e rosto o tempo inteiro, sem cortes, para reaproveitar depois."
          blob={take.full}
          durationSec={take.durationSec}
          fileName={`${title} - completo.webm`}
          onExport={() => onExport(take.full, `${title} (completo)`, take.durationSec)}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-border p-3 space-y-2">
          <p className="text-xs font-medium text-muted-foreground flex items-center gap-2">
            <Scissors className="w-3.5 h-3.5" />
            Trocas de layout
          </p>
          <ul className="space-y-1">
            {take.cuts.map((cut, i) => (
              <li key={i} className="flex items-center gap-3 text-sm">
                <span className="font-mono text-xs text-muted-foreground w-12 shrink-0">
                  {formatClock(cut.atSec)}
                </span>
                <span>{LAYOUTS.find((l) => l.value === cut.layout)?.label ?? cut.layout}</span>
              </li>
            ))}
          </ul>
        </div>

        <LiveScript items={script} onChange={onScriptChange} />
      </div>

      <p className="text-[11px] text-muted-foreground">
        Os arquivos saem em WebM. A conversão para MP4 e a extração do áudio em WAV entram
        na próxima etapa, no servidor.
      </p>
    </div>
  );
}
