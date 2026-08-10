import { useEffect, useRef, useState } from "react";

import { formatShortcut, matchesShortcut } from "./types";
import type { LayoutMode, ShortcutSlot } from "./types";

interface HoldState {
  /** Rótulo da combinação sendo segurada agora, se houver. */
  key: string | null;
  /** Fração de 0 a 1 do tempo de pressão já cumprido. */
  progress: number;
}

interface Options {
  shortcuts: ShortcutSlot[];
  holdMs: number;
  enabled: boolean;
  onCommit: (layout: LayoutMode) => void;
}

/**
 * Troca de layout por pressão longa: a tecla precisa ficar segurada pelo tempo
 * configurado. Isso evita que um toque acidental corte o quadro no meio da
 * gravação — e o progresso volta a zero se a tecla for solta antes.
 */
export function useHoldShortcuts({
  shortcuts,
  holdMs,
  enabled,
  onCommit,
}: Options): HoldState {
  const [state, setState] = useState<HoldState>({ key: null, progress: 0 });

  // O handler é registrado uma vez; estas refs mantêm os valores atuais.
  const shortcutsRef = useRef(shortcuts);
  const holdRef = useRef(holdMs);
  const commitRef = useRef(onCommit);
  shortcutsRef.current = shortcuts;
  holdRef.current = holdMs;
  commitRef.current = onCommit;

  useEffect(() => {
    if (!enabled) {
      setState({ key: null, progress: 0 });
      return;
    }

    let heldSlot: ShortcutSlot | null = null;
    let startedAt = 0;
    let raf = 0;

    const stopTracking = () => {
      cancelAnimationFrame(raf);
      heldSlot = null;
      setState({ key: null, progress: 0 });
    };

    const tick = () => {
      if (!heldSlot) return;
      const elapsed = performance.now() - startedAt;
      const total = Math.max(1, holdRef.current);
      const progress = Math.min(1, elapsed / total);
      setState({ key: formatShortcut(heldSlot), progress });

      if (progress >= 1) {
        commitRef.current(heldSlot.layout);
        stopTracking();
        return;
      }
      raf = requestAnimationFrame(tick);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // Digitar num campo não deve disparar troca de layout.
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      ) {
        return;
      }
      const slot = shortcutsRef.current.find((s) => matchesShortcut(s, e));
      if (!slot) return;
      e.preventDefault();
      // `keydown` repete enquanto a tecla fica presa: só o primeiro conta.
      if (heldSlot?.key === slot.key) return;

      heldSlot = slot;
      startedAt = performance.now();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      // Soltar a tecla principal ou qualquer modificador cancela a contagem.
      if (heldSlot && (e.key.toLowerCase() === heldSlot.key.toLowerCase() || !matchesShortcut(heldSlot, e))) {
        stopTracking();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    // Perder o foco da janela deixaria a tecla "presa" para sempre.
    window.addEventListener("blur", stopTracking);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", stopTracking);
    };
  }, [enabled]);

  return state;
}
