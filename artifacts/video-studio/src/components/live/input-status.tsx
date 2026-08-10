import { AlertTriangle, Circle, Loader2, Mic, MicOff, Video, VideoOff } from "lucide-react";

import type { MicLevel } from "@/lib/live/use-mic-level";

/** Quantas barras formam o medidor de volume. */
const BARS = 14;

interface LevelBarsProps {
  /** Volume de 0 a 1, ou null quando a fonte não existe. */
  level: number | null;
  /** Texto mostrado quando a fonte não chegou. */
  absentNote: string;
  /** Empilhado: barra em cima e legenda embaixo, para caber em coluna. */
  stacked?: boolean;
}

/** Barras de volume de uma fonte de áudio, com aviso quando ela não veio. */
export function LevelBars({ level, absentNote, stacked }: LevelBarsProps) {
  if (level === null) {
    return (
      <div
        className={`flex items-center gap-1.5 text-[10px] text-amber-500 leading-tight ${
          stacked ? "flex-col text-center h-[34px] justify-center" : ""
        }`}
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        {absentNote}
      </div>
    );
  }

  const active = Math.round(level * BARS);
  return (
    <div className={`flex gap-1.5 ${stacked ? "flex-col items-center" : "items-center"}`}>
      <div className="flex items-end gap-[3px] h-4">
        {Array.from({ length: BARS }, (_, i) => (
          <span
            key={i}
            className={`w-[3px] rounded-full transition-colors duration-75 ${
              i < active
                ? i > BARS * 0.8
                  ? "bg-amber-500"
                  : "bg-emerald-500"
                : "bg-muted-foreground/25"
            }`}
            style={{ height: `${40 + (i / BARS) * 60}%` }}
          />
        ))}
      </div>
      <span className="text-[10px] text-muted-foreground leading-tight">
        {active > 0 ? "captando" : "sem som"}
      </span>
    </div>
  );
}

interface MicStatusProps {
  mic: MicLevel;
  /** Falso quando o usuário desligou o microfone de propósito. */
  enabled: boolean;
}

/**
 * Medidor de volume do microfone: barras acompanhando a fala quando há sinal,
 * e um alerta quando o aparelho não abre ou está mudo há alguns segundos.
 */
export function MicStatus({ mic, enabled }: MicStatusProps) {
  if (!enabled) {
    return (
      <Row icon={<MicOff className="w-3.5 h-3.5" />} tone="muted">
        Microfone desligado. Nada dele entra na gravação.
      </Row>
    );
  }

  if (mic.status === "loading") {
    return (
      <Row icon={<Loader2 className="w-3.5 h-3.5 animate-spin" />} tone="muted">
        Abrindo o microfone...
      </Row>
    );
  }

  if (mic.status === "error") {
    return (
      <Row icon={<AlertTriangle className="w-3.5 h-3.5" />} tone="warn">
        {mic.error ?? "Microfone indisponível."}
      </Row>
    );
  }

  // Cada barra acende quando o volume passa da fatia dela.
  const active = Math.round(mic.level * BARS);

  return (
    <div className="flex items-center gap-3">
      <Mic
        className={`w-4 h-4 shrink-0 ${mic.status === "silent" ? "text-amber-500" : "text-emerald-500"}`}
      />
      <div className="flex items-end gap-[3px] h-5">
        {Array.from({ length: BARS }, (_, i) => {
          const on = i < active;
          return (
            <span
              key={i}
              className={`w-[3px] rounded-full transition-[height,background-color] duration-75 ${
                on
                  ? i > BARS * 0.8
                    ? "bg-amber-500"
                    : "bg-emerald-500"
                  : "bg-muted-foreground/25"
              }`}
              style={{ height: `${30 + (i / BARS) * 70}%` }}
            />
          );
        })}
      </div>
      {mic.status === "silent" ? (
        <span className="text-[11px] text-amber-500 leading-snug">
          Sem som há alguns segundos. Confira se o microfone não está mudo.
        </span>
      ) : (
        <span className="text-[11px] text-muted-foreground">Captando som</span>
      )}
    </div>
  );
}

interface CameraStatusProps {
  stream: MediaStream | null;
  loading: boolean;
}

/** Sinal de que a câmera está de fato entregando imagem. */
export function CameraStatus({ stream, loading }: CameraStatusProps) {
  if (loading) {
    return (
      <Row icon={<Loader2 className="w-3.5 h-3.5 animate-spin" />} tone="muted">
        Abrindo a câmera...
      </Row>
    );
  }

  const track = stream?.getVideoTracks()[0];
  const live = track?.readyState === "live" && !track.muted;

  if (!live) {
    return (
      <Row icon={<VideoOff className="w-3.5 h-3.5" />} tone="warn">
        Câmera indisponível. Os layouts com rosto vão gravar só a tela.
      </Row>
    );
  }

  return (
    <div className="flex items-center gap-2 text-emerald-500">
      <Circle className="w-2.5 h-2.5 fill-current animate-pulse" />
      <Video className="w-4 h-4" />
      <span className="text-[11px]">Câmera ativa</span>
    </div>
  );
}

function Row({
  icon,
  tone,
  children,
}: {
  icon: React.ReactNode;
  tone: "muted" | "warn";
  children: React.ReactNode;
}) {
  const color = tone === "warn" ? "text-amber-500" : "text-muted-foreground";
  return (
    <div className={`flex items-center gap-2 text-[11px] leading-snug ${color}`}>
      <span className="shrink-0">{icon}</span>
      {children}
    </div>
  );
}
