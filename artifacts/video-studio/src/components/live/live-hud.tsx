import { Circle, Eye } from "lucide-react";

import { LAYOUTS, formatShortcut, type LayoutMode, type ShortcutSlot } from "@/lib/live/types";

interface LiveHudProps {
  shortcuts: ShortcutSlot[];
  active: LayoutMode;
  /** Tecla sendo segurada agora, para preencher a barra do slot. */
  holdKey: string | null;
  holdProgress: number;
  elapsedSec: number;
  paused: boolean;
  /** Falso durante o ensaio: o relógio some e o ponto vermelho não pisca. */
  recording: boolean;
  onPick: (layout: LayoutMode) => void;
}

function formatClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * Barra fixa no topo da gravação: minutagem e os três atalhos com o que cada
 * número faz, para não precisar decorar nada no meio da live.
 */
export function LiveHud({
  shortcuts,
  active,
  holdKey,
  holdProgress,
  elapsedSec,
  paused,
  recording,
  onPick,
}: LiveHudProps) {
  return (
    <div className="flex flex-wrap items-stretch gap-2 rounded-xl border border-border bg-card/60 p-2">
      <div className="flex items-center gap-2 px-3 rounded-lg bg-muted/60">
        {recording ? (
          <>
            <Circle
              className={`w-3 h-3 fill-current ${paused ? "text-muted-foreground" : "text-red-500 animate-pulse"}`}
            />
            <span className="font-mono text-lg tabular-nums">{formatClock(elapsedSec)}</span>
            {paused && <span className="text-[11px] text-muted-foreground">pausado</span>}
          </>
        ) : (
          <>
            <Eye className="w-4 h-4 text-muted-foreground" />
            <span className="text-sm text-muted-foreground">Prévia</span>
          </>
        )}
      </div>

      {shortcuts.map((slot) => {
        const meta = LAYOUTS.find((l) => l.value === slot.layout);
        const isActive = active === slot.layout;
        const label = formatShortcut(slot);
        const isHolding = holdKey === label;
        return (
          <button
            key={`${label}-${slot.layout}`}
            type="button"
            onClick={() => onPick(slot.layout)}
            title={meta?.hint}
            className={`relative flex-1 min-w-[168px] overflow-hidden rounded-lg border px-3 py-2 text-left transition-colors ${
              isActive
                ? "border-primary bg-primary/10"
                : "border-border hover:bg-muted/50"
            }`}
          >
            {isHolding && (
              <span
                className="absolute inset-y-0 left-0 bg-primary/25"
                style={{ width: `${holdProgress * 100}%` }}
              />
            )}
            <span className="relative flex items-center gap-2">
              <kbd className="min-w-6 h-6 px-1 shrink-0 rounded border border-border bg-muted text-xs font-mono flex items-center justify-center">
                {label}
              </kbd>
              <span className="min-w-0">
                <span className="block text-sm truncate">{meta?.label}</span>
                <span className="block text-[11px] text-muted-foreground truncate">
                  {isActive ? "no ar agora" : "segure para trocar"}
                </span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
