import { createContext, useContext, useEffect, useState } from "react";

const STORAGE_KEY = "vis-cursor-color";
export const DEFAULT_CURSOR_COLOR = "#7c5cfc";

export const CURSOR_PRESETS = [
  { value: "#7c5cfc", label: "Roxo" },
  { value: "#10b981", label: "Verde" },
  { value: "#3b82f6", label: "Azul" },
  { value: "#f59e0b", label: "Âmbar" },
  { value: "#ef4444", label: "Vermelho" },
  { value: "#ec4899", label: "Rosa" },
  { value: "#e5e7eb", label: "Branco" },
];

type CursorState = {
  color: string;
  setColor: (color: string) => void;
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
};

const CursorContext = createContext<CursorState>({
  color: DEFAULT_CURSOR_COLOR,
  setColor: () => null,
  enabled: true,
  setEnabled: () => null,
});

/** Ponteiro estilo "seta cheia" com contorno claro, colorido pelo usuário. */
export function cursorSvgUrl(color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26">
    <g transform="translate(2 2)">
      <path d="M1.2 0.6 L19.4 9.1 C20.3 9.5 20.2 10.8 19.3 11.1 L11.8 13.4 C11.5 13.5 11.3 13.7 11.2 14 L8.5 21.3 C8.2 22.2 6.9 22.2 6.6 21.3 L0.1 2.2 C-0.2 1.2 0.3 0.2 1.2 0.6 Z"
        fill="${color}" stroke="rgba(255,255,255,0.92)" stroke-width="1.6" stroke-linejoin="round"/>
    </g>
  </svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s+/g, " "))}") 4 3`;
}

export function CursorProvider({ children }: { children: React.ReactNode }) {
  const [color, setColorState] = useState<string>(
    () => localStorage.getItem(STORAGE_KEY) || DEFAULT_CURSOR_COLOR,
  );
  const [enabled, setEnabledState] = useState<boolean>(
    () => localStorage.getItem(`${STORAGE_KEY}-enabled`) !== "false",
  );

  useEffect(() => {
    const id = "vis-cursor-style";
    let el = document.getElementById(id) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement("style");
      el.id = id;
      document.head.appendChild(el);
    }
    if (!enabled) {
      el.textContent = "";
      return;
    }
    const c = cursorSvgUrl(color);
    // Só no estúdio (html.vis-cursor). O player público mantém o cursor nativo.
    el.textContent = `
      html.vis-cursor, html.vis-cursor body { cursor: ${c}, auto; }
      html.vis-cursor a, html.vis-cursor button, html.vis-cursor [role="button"],
      html.vis-cursor .cursor-pointer, html.vis-cursor label { cursor: ${c}, pointer; }
    `;
  }, [color, enabled]);

  const value: CursorState = {
    color,
    enabled,
    setColor: (c: string) => {
      localStorage.setItem(STORAGE_KEY, c);
      setColorState(c);
    },
    setEnabled: (v: boolean) => {
      localStorage.setItem(`${STORAGE_KEY}-enabled`, String(v));
      setEnabledState(v);
    },
  };

  return <CursorContext.Provider value={value}>{children}</CursorContext.Provider>;
}

export const useCursor = () => useContext(CursorContext);
