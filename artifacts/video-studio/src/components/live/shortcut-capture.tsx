import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { formatShortcut, type ShortcutBinding } from "@/lib/live/types";

interface ShortcutCaptureProps {
  binding: ShortcutBinding;
  onChange: (binding: ShortcutBinding) => void;
  /** Combinações já usadas nos outros slots, para recusar duplicidade. */
  taken: ShortcutBinding[];
}

/** Teclas que só existem como modificador: sozinhas não formam um atalho. */
const MODIFIER_KEYS = new Set(["Control", "Meta", "Alt", "Shift"]);

function sameBinding(a: ShortcutBinding, b: ShortcutBinding): boolean {
  return (
    a.key.toLowerCase() === b.key.toLowerCase() &&
    !!a.ctrl === !!b.ctrl &&
    !!a.meta === !!b.meta &&
    !!a.alt === !!b.alt &&
    !!a.shift === !!b.shift
  );
}

/**
 * Botão que grava a próxima combinação pressionada. Enquanto está ouvindo,
 * captura tudo — inclusive atalhos do navegador — para que o usuário possa
 * escolher a combinação que quiser.
 */
export function ShortcutCapture({ binding, onChange, taken }: ShortcutCaptureProps) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!listening) return;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === "Escape") {
        setListening(false);
        return;
      }
      // Esperamos a tecla de verdade: modificador sozinho não vale.
      if (MODIFIER_KEYS.has(e.key)) return;

      const next: ShortcutBinding = {
        key: e.key,
        ctrl: e.ctrlKey,
        meta: e.metaKey,
        alt: e.altKey,
        shift: e.shiftKey,
      };

      if (taken.some((t) => sameBinding(t, next))) {
        setError("Esta combinação já está em outro atalho.");
        return;
      }

      setError(null);
      onChange(next);
      setListening(false);
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [listening, onChange, taken]);

  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        size="sm"
        variant={listening ? "default" : "outline"}
        onClick={() => {
          setError(null);
          setListening((v) => !v);
        }}
        className="w-full font-mono h-8"
        title="Clique e pressione a combinação desejada"
      >
        {listening ? "Pressione..." : formatShortcut(binding)}
      </Button>
      {error && <span className="text-[10px] text-amber-500 leading-tight">{error}</span>}
    </div>
  );
}
