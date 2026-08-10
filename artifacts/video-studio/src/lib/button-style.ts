import type { CSSProperties } from "react";

/** Tipos de apresentação da interação de botão. */
export const BUTTON_STYLES = [
  { value: "rounded", label: "Com botão" },
  { value: "text", label: "Sem botão (texto com link)" },
] as const;

export type ButtonStyle = "rounded" | "square" | "text";

/** Arredondamento padrão quando o usuário ainda não mexeu na barrinha. */
export const DEFAULT_BUTTON_RADIUS = 50;

export interface ButtonAppearance {
  buttonStyle?: string;
  buttonRadius?: number;
  buttonColor?: string;
  buttonTextColor?: string;
}

/** true quando a interação é só um texto com link, sem caixa de botão. */
export function isTextOnlyButton(config: ButtonAppearance): boolean {
  return config.buttonStyle === "text";
}

/**
 * Converte 0-100 em raio real: 0 é canto reto e 100 arredonda as pontas por
 * completo (metade da altura do botão, que é o máximo que faz sentido).
 */
export function radiusFromPercent(percent: number, buttonHeightPx = 48): number {
  const clamped = Math.max(0, Math.min(100, percent));
  return (clamped / 100) * (buttonHeightPx / 2);
}

/**
 * Classe e estilo do botão. `square` é mantido por compatibilidade com projetos
 * criados antes da barrinha de arredondamento e equivale a 0%.
 */
export function buttonShape(
  config: ButtonAppearance | string | undefined,
  heightPx = 48,
): { className: string; style: CSSProperties } {
  // Assinatura antiga aceitava só a string do estilo.
  const cfg: ButtonAppearance =
    typeof config === "string" ? { buttonStyle: config } : (config ?? {});

  const text = cfg.buttonTextColor || "#fff";

  if (cfg.buttonStyle === "text") {
    return {
      className: "px-1 py-1 underline underline-offset-4",
      style: {
        backgroundColor: "transparent",
        color: cfg.buttonColor || "var(--primary)",
      },
    };
  }

  const percent =
    cfg.buttonRadius ?? (cfg.buttonStyle === "square" ? 0 : DEFAULT_BUTTON_RADIUS);

  return {
    className: "px-6 py-3",
    style: {
      backgroundColor: cfg.buttonColor || "var(--primary)",
      color: text,
      borderRadius: radiusFromPercent(percent, heightPx),
    },
  };
}
