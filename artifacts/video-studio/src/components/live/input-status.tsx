import { useEffect, useRef } from "react";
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
 * Leitura da banda em palavras. O corte em 9 kHz separa o perfil de chamada do
 * Bluetooth, que amostra a 16 kHz e portanto não passa de 8 kHz de conteúdo,
 * de qualquer captura decente. Acima de 15 kHz já é banda cheia de estúdio.
 */
export function BandReading({ bandHz, bandStatus }: Pick<MicLevel, "bandHz" | "bandStatus">) {
  if (bandHz === 0) {
    const note =
      bandStatus === "calibrating"
        ? "Fique em silêncio um instante, depois fale para medir a banda"
        : bandStatus === "quiet"
          ? "Fale mais alto ou mais perto: o sinal está fraco demais para medir"
          : "Fale alguns segundos para medir a banda";
    return <span className="text-[10px] text-muted-foreground">{note}</span>;
  }

  const kHz = (bandHz / 1000).toFixed(1).replace(".", ",");
  const verdict =
    bandHz >= 15000
      ? { text: "banda cheia", tone: "text-emerald-500" }
      : bandHz >= 9000
        ? { text: "banda média", tone: "text-muted-foreground" }
        : { text: "perfil de chamada", tone: "text-amber-500" };

  return (
    <span
      className={`text-[10px] ${verdict.tone}`}
      title="Maior frequência com conteúdo medida até agora"
    >
      {kHz} kHz, {verdict.text}
    </span>
  );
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
        <div className="flex flex-col leading-tight">
          <span className="text-[11px] text-muted-foreground">Captando som</span>
          <div className="flex items-center gap-1.5">
            <BandReading bandHz={mic.bandHz} bandStatus={mic.bandStatus} />
            {mic.bandHz > 0 && (
              <button
                type="button"
                onClick={mic.remeasure}
                className="text-[10px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
                title="Zera a medida para comparar outra condição"
              >
                medir de novo
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface CameraStatusProps {
  stream: MediaStream | null;
  loading: boolean;
  /** Motivo da falha, quando o navegador soube explicar. */
  error?: string | null;
}

/** Sinal de que a câmera está de fato entregando imagem. */
export function CameraStatus({ stream, loading, error }: CameraStatusProps) {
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
        {error ?? "Câmera indisponível. Os layouts com rosto vão gravar só a tela."}
      </Row>
    );
  }

  return (
    <div className="flex items-center gap-3">
      {/*
        Imagem crua da câmera, sem passar pelo compositor. Serve para separar
        "a câmera não entrega imagem" de "o compositor não desenha": se aqui
        aparece e na composição não, o problema é meu.
      */}
      <RawCameraThumb stream={stream} />
      <div className="flex items-center gap-2 text-emerald-500">
        <Circle className="w-2.5 h-2.5 fill-current animate-pulse" />
        <Video className="w-4 h-4" />
        <span className="text-[11px]">Câmera ativa</span>
      </div>
    </div>
  );
}

function RawCameraThumb({ stream }: { stream: MediaStream | null }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    void el.play().catch(() => {});
  }, [stream]);

  return (
    <video
      ref={ref}
      muted
      playsInline
      className="w-20 h-12 rounded border border-border bg-black object-cover shrink-0"
      title="Imagem direta da câmera, sem composição"
    />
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
