import { useEffect, useRef, useState } from "react";

import { captureMic } from "./devices";

export type MicStatus = "loading" | "ok" | "silent" | "error";

export interface MicLevel {
  status: MicStatus;
  /** Volume atual de 0 a 1, já suavizado para a barra não tremer. */
  level: number;
  error: string | null;
}

/** Quanto tempo sem nenhum som até avisar que o microfone parece mudo. */
const SILENCE_MS = 4000;
/** Acima disto já conta como som: descarta o ruído de fundo do conversor. */
const NOISE_FLOOR = 0.012;

/**
 * Abre o microfone escolhido só para medir o volume e alimentar o indicador
 * da tela de preparação. É um stream próprio, separado do que a gravação usa.
 */
export function useMicLevel(deviceId: string | null, enabled: boolean): MicLevel {
  const [status, setStatus] = useState<MicStatus>("loading");
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const smoothed = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setStatus("ok");
      setLevel(0);
      return;
    }

    let canceled = false;
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    let raf = 0;
    let lastSound = performance.now();

    setStatus("loading");
    setError(null);

    void (async () => {
      try {
        stream = await captureMic(deviceId);
        if (canceled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        context = new AudioContext();
        const source = context.createMediaStreamSource(stream);
        const analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser);

        const buffer = new Float32Array(analyser.fftSize);
        setStatus("ok");

        const tick = () => {
          if (canceled) return;
          analyser.getFloatTimeDomainData(buffer);

          // Média quadrática: representa volume percebido melhor que o pico.
          let sum = 0;
          for (let i = 0; i < buffer.length; i++) sum += buffer[i]! * buffer[i]!;
          const rms = Math.sqrt(sum / buffer.length);

          // Sobe rápido e desce devagar, para o olho acompanhar a fala.
          smoothed.current =
            rms > smoothed.current
              ? rms
              : smoothed.current * 0.85 + rms * 0.15;

          const now = performance.now();
          if (rms > NOISE_FLOOR) lastSound = now;
          setStatus(now - lastSound > SILENCE_MS ? "silent" : "ok");
          setLevel(Math.min(1, smoothed.current * 6));

          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch (err) {
        if (canceled) return;
        setStatus("error");
        setError(
          err instanceof DOMException && err.name === "NotAllowedError"
            ? "Permissão do microfone negada."
            : "Não foi possível abrir este microfone.",
        );
      }
    })();

    return () => {
      canceled = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      void context?.close().catch(() => {});
    };
  }, [deviceId, enabled]);

  return { status, level, error };
}
