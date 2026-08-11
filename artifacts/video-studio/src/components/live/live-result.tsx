import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Combine,
  Download,
  Loader2,
  MonitorPlay,
  RotateCcw,
  Scissors,
  Video,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LiveScript, type ScriptItem } from "@/components/live/live-script";
import { SceneStrip } from "@/components/live/scene-strip";
import { LAYOUTS, type LayoutCut } from "@/lib/live/types";
import { joinParts } from "@/lib/live/ffmpeg";
import { DownloadConverted } from "@/components/live/download-converted";

/** Um trecho gravado entre dois pontos de salvamento. */
export interface LiveScene {
  id: string;
  /** Gravação com as transições de layout aplicadas. */
  edited: Blob;
  /** Gravação bruta: tela com o rosto sempre no quadro. */
  full: Blob;
  durationSec: number;
  cuts: LayoutCut[];
}

interface LiveResultProps {
  scenes: LiveScene[];
  script: ScriptItem[];
  onScriptChange: (items: ScriptItem[]) => void;
  onDiscard: () => void;
  onExport: (
    blob: Blob,
    title: string,
    durationSec: number,
    source: "live" | "upload",
  ) => void;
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
  baseName,
  onSaveToLives,
  onCreateProject,
  canExport,
}: {
  title: string;
  hint: string;
  blob: Blob;
  durationSec: number;
  baseName: string;
  onSaveToLives: () => void;
  onCreateProject: () => void;
  canExport: boolean;
}) {
  const url = useBlobUrl(blob);
  // O contêiner depende do codec gravado: com H.264 a renderização já entrega
  // MP4. Rótulo e extensão precisam seguir o arquivo, não o contrário.
  const format = blob.type.includes("mp4") ? "MP4" : "WebM";
  return (
    <div className="rounded-xl border border-border overflow-hidden">
      <video src={url} controls className="w-full aspect-video bg-black" />
      <div className="p-3 space-y-2">
        <div>
          <p className="text-sm font-medium">{title}</p>
          <p className="text-[11px] text-muted-foreground leading-snug">{hint}</p>
        </div>
        <p className="text-[11px] font-mono text-muted-foreground">
          {formatClock(durationSec)} · {formatSize(blob.size)} · {format}
        </p>
        <div className="space-y-2">
          <Button
            size="sm"
            className="w-full gap-2"
            onClick={onSaveToLives}
            disabled={!canExport}
          >
            <MonitorPlay className="w-3.5 h-3.5" />
            Salvar em Lives
          </Button>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              className="flex-1 gap-2"
              onClick={onCreateProject}
              disabled={!canExport}
            >
              <Video className="w-3.5 h-3.5" />
              Criar interações
            </Button>
            <Button size="sm" variant="outline" className="gap-2" asChild>
              <a href={url} download={`${baseName}.${format.toLowerCase()}`}>
                <Download className="w-3.5 h-3.5" />
                {format}
              </a>
            </Button>
          </div>
          <DownloadConverted source={blob} baseName={baseName} />
        </div>
      </div>
    </div>
  );
}

export function LiveResult({
  scenes,
  script,
  onScriptChange,
  onDiscard,
  onExport,
}: LiveResultProps) {
  const [title, setTitle] = useState("Gravação Live");
  /** Resultado da junção das partes: só existe depois de processado. */
  const [joined, setJoined] = useState<{ edited: Blob; full: Blob } | null>(null);
  const [joining, setJoining] = useState(false);
  const [progress, setProgress] = useState(0);
  const [joinError, setJoinError] = useState<string | null>(null);

  const join = async () => {
    setJoining(true);
    setJoinError(null);
    setProgress(0);
    try {
      const edited = await joinParts(
        scenes.map((s) => s.edited),
        (p) => setProgress(p.ratio),
      );
      const full = await joinParts(
        scenes.map((s) => s.full),
        (p) => setProgress(p.ratio),
      );
      setJoined({ edited, full });
    } catch (err) {
      setJoinError(
        err instanceof Error ? err.message : "Não foi possível juntar as partes.",
      );
    } finally {
      setJoining(false);
    }
  };
  // Renderiza assim que a gravação termina: juntar era um passo manual que o
  // usuário tinha de descobrir, e chegar à tela final com um vídeo inutilizável
  // é pior do que esperar alguns segundos por ele pronto.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || scenes.length < 2) return;
    started.current = true;
    void join();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenes.length]);

  const [selectedId, setSelectedId] = useState(scenes[0]?.id ?? "");

  const selected = scenes.find((s) => s.id === selectedId) ?? scenes[0]!;
  const totalSec = scenes.reduce((sum, s) => sum + s.durationSec, 0);
  const sceneNumber = scenes.findIndex((s) => s.id === selected.id) + 1;
  const sceneTitle = scenes.length > 1 ? `${title} — parte ${sceneNumber}` : title;
  // Com mais de uma parte, salvar uma delas como "o vídeo" seria entregar
  // material incompleto: a junção depende do passo de servidor.
  const canExportWhole = scenes.length === 1 || joined !== null;

  // Com uma parte só, a própria gravação já é o vídeo final.
  const finalEdited = joined?.edited ?? (scenes.length === 1 ? scenes[0]!.edited : null);
  const finalFull = joined?.full ?? (scenes.length === 1 ? scenes[0]!.full : null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Gravação concluída</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {formatClock(totalSec)} em {scenes.length} parte
            {scenes.length === 1 ? "" : "s"}, gravadas em sequência.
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

      {scenes.length > 1 && (
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-3 flex-wrap">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">
              Partes da gravação
            </Label>
            {/* Sem esta linha a tela não conta que a renderização já
                aconteceu, e as partes parecem soltas mesmo depois de unidas. */}
            {joined && (
              <span className="text-[11px] text-emerald-500 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" />
                Já renderizadas num vídeo só de {formatClock(totalSec)}, abaixo
              </span>
            )}
          </div>
          <SceneStrip
            scenes={scenes}
            selectedId={selected.id}
            onSelect={setSelectedId}
          />
        </div>
      )}

      {finalEdited && finalFull ? (
      <div className="grid gap-4 md:grid-cols-2">
        <TakeCard
          title="Vídeo editado"
          hint="Com as trocas de layout aplicadas, do jeito que você conduziu."
          blob={finalEdited}
          durationSec={totalSec}
          baseName={`${title} - editado`}
          canExport={canExportWhole}
          onSaveToLives={() => onExport(finalEdited, title, totalSec, "live")}
          onCreateProject={() => onExport(finalEdited, title, totalSec, "upload")}
        />
        <TakeCard
          title="Vídeo completo"
          hint="Tela e rosto o tempo inteiro, sem cortes, para reaproveitar depois."
          blob={finalFull}
          durationSec={totalSec}
          baseName={`${title} - completo`}
          canExport={canExportWhole}
          onSaveToLives={() => onExport(finalFull, `${title} (completo)`, totalSec, "live")}
          onCreateProject={() =>
            onExport(finalFull, `${title} (completo)`, totalSec, "upload")
          }
        />
      </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-border p-3 space-y-2">
          <p className="text-xs font-medium text-muted-foreground flex items-center gap-2">
            <Scissors className="w-3.5 h-3.5" />
            Trocas de layout desta cena
          </p>
          <ul className="space-y-1">
            {selected.cuts.map((cut, i) => (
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

      {!canExportWhole && (
        <div className="rounded-lg border border-primary/40 bg-primary/5 p-4 space-y-3">
          <div>
            <p className="text-sm font-medium">
              {joining
                ? `Renderizando as ${scenes.length} partes num vídeo só`
                : `Renderizar as ${scenes.length} partes num vídeo só`}
            </p>
            <p className="text-[11px] text-muted-foreground leading-relaxed mt-1">
              Cada pausa fechou um arquivo próprio, e é isso que permitiu regravar só a
              última parte. A renderização acontece aqui no navegador, copiando os fluxos
              sem recodificar — rápido, e sem enviar nada para lugar nenhum.
            </p>
          </div>

          {/* Sem falha, não há botão: a renderização já começou sozinha. */}
          {!joining && (
            <Button onClick={() => void join()} className="gap-2">
              <Combine className="w-4 h-4" />
              {joinError ? "Tentar de novo" : "Renderizar"}
            </Button>
          )}

          {joining && (
            <div className="space-y-1">
              <div className="h-1 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-primary transition-[width]"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
              <p className="text-[10px] text-muted-foreground">
                {progress > 0
                  ? `${Math.round(progress * 100)}%`
                  : "Carregando o conversor (só na primeira vez)..."}
              </p>
            </div>
          )}

          {joinError && <p className="text-[11px] text-amber-500">{joinError}</p>}
        </div>
      )}

      <p className="text-[11px] text-muted-foreground leading-relaxed">
        <strong className="text-foreground">Salvar em Lives</strong> guarda a gravação com o
        nome escolhido, na pasta Lives. <strong className="text-foreground">Criar
        interações</strong> leva o vídeo direto para o canvas. O formato do arquivo está
        indicado em cada um: gravações em H.264 já saem em MP4, e os botões de MP4 e WAV
        convertem sob demanda, aqui mesmo no navegador.
      </p>
    </div>
  );
}
