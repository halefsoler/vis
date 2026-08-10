import { useEffect, useMemo } from "react";
import { RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { LiveScene } from "@/components/live/live-result";

interface SceneReviewProps {
  scene: LiveScene;
  index: number;
  total: number;
  onReRecord: () => void;
}

function formatClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * Revisão da parte recém-gravada, no próprio ensaio. Sem isso, decidir entre
 * regravar e seguir o roteiro seria no escuro — e regravar depois de já ter
 * gravado a parte seguinte custaria as duas.
 */
export function SceneReview({ scene, index, total, onReRecord }: SceneReviewProps) {
  const url = useMemo(() => URL.createObjectURL(scene.edited), [scene.edited]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  return (
    <div className="rounded-xl border border-border p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">
          Parte {index} de {total} · {formatClock(scene.durationSec)}
        </p>
        <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs" onClick={onReRecord}>
          <RotateCcw className="w-3.5 h-3.5" />
          Regravar
        </Button>
      </div>

      {/* `key` no blob: trocar de parte precisa recarregar o player, senão ele
          continua tocando a anterior. */}
      <video
        key={url}
        src={url}
        controls
        className="w-full rounded-lg bg-black aspect-video"
      />

      <p className="text-[11px] text-muted-foreground leading-snug">
        Assista antes de seguir. Regravar troca só esta parte; as anteriores ficam.
      </p>
    </div>
  );
}
