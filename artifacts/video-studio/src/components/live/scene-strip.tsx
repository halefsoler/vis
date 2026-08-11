import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

import { LAYOUTS } from "@/lib/live/types";
import type { LiveScene } from "@/components/live/live-result";

/**
 * As partes na ordem em que foram gravadas, com imagem, minutagem e as trocas
 * de layout de cada uma. Serve para conferir o material antes de renderizar:
 * uma lista de durações não diz se a parte três ficou boa.
 */

function formatClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** URL de objeto revogada quando o blob muda ou o componente sai. */
function useBlobUrl(blob: Blob): string {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return url;
}

interface ScenePreviewProps {
  scene: LiveScene;
  index: number;
  /** Segundo em que esta parte começa no vídeo final. */
  startSec: number;
  active: boolean;
  onSelect: () => void;
}

function ScenePreview({ scene, index, startSec, active, onSelect }: ScenePreviewProps) {
  const url = useBlobUrl(scene.edited);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  const toggle = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => {});
    else el.pause();
  };

  return (
    <div
      className={`rounded-lg border overflow-hidden transition-colors ${
        active ? "border-primary/60 bg-primary/5" : "border-border"
      }`}
    >
      <div className="relative bg-black aspect-video">
        <video
          ref={videoRef}
          src={url}
          muted
          playsInline
          preload="metadata"
          className="w-full h-full object-contain"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onClick={toggle}
        />
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? "Pausar" : "Reproduzir"}
          className="absolute bottom-2 left-2 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black/85"
        >
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>
        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono">
          {formatClock(scene.durationSec)}
        </span>
      </div>

      <button
        type="button"
        onClick={onSelect}
        className="w-full text-left p-2.5 space-y-1.5"
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-medium">Parte {index + 1}</span>
          {/* Onde ela cai no vídeo final: é o que permite achar o trecho
              depois, quando as partes já viraram um arquivo só. */}
          <span className="font-mono text-[11px] text-muted-foreground">
            entra em {formatClock(startSec)}
          </span>
        </div>

        {scene.cuts.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">Sem troca de layout.</p>
        ) : (
          <ul className="space-y-0.5">
            {scene.cuts.map((cut, i) => (
              <li key={i} className="flex items-center gap-2 text-[11px]">
                <span className="font-mono text-muted-foreground w-10 shrink-0">
                  {formatClock(cut.atSec)}
                </span>
                <span className="truncate">
                  {LAYOUTS.find((l) => l.value === cut.layout)?.label ?? cut.layout}
                </span>
              </li>
            ))}
          </ul>
        )}
      </button>
    </div>
  );
}

interface SceneStripProps {
  scenes: LiveScene[];
  selectedId: string;
  onSelect: (id: string) => void;
}

export function SceneStrip({ scenes, selectedId, onSelect }: SceneStripProps) {
  // Início de cada parte no vídeo final: soma das durações das anteriores.
  const starts: number[] = [];
  scenes.reduce((acc, scene) => {
    starts.push(acc);
    return acc + scene.durationSec;
  }, 0);

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {scenes.map((scene, index) => (
        <ScenePreview
          key={scene.id}
          scene={scene}
          index={index}
          startSec={starts[index]!}
          active={scene.id === selectedId}
          onSelect={() => onSelect(scene.id)}
        />
      ))}
    </div>
  );
}
