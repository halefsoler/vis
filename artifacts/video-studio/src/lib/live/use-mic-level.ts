import { useCallback, useEffect, useRef, useState } from "react";

import { captureMic, micProcessing } from "./devices";

export type MicStatus = "loading" | "ok" | "silent" | "error";

export interface MicLevel {
  status: MicStatus;
  /** Volume atual de 0 a 1, já suavizado para a barra não tremer. */
  level: number;
  /**
   * Maior frequência com energia já observada, em hertz. Zero enquanto ninguém
   * falou. É a medida honesta da qualidade do microfone: o perfil de chamada do
   * Bluetooth não produz nada acima de 8 kHz, por mais que o navegador informe
   * uma taxa de amostragem alta depois de reamostrar.
   */
  bandHz: number;
  /** Por que a banda ainda não foi medida, quando não foi. */
  bandStatus: BandStatus;
  /**
   * Zera a banda medida sem reabrir o microfone. Existe para comparar
   * condições — tirar um fone, mudar de sala — sem confundir a leitura nova
   * com o melhor resultado da condição anterior, que fica guardado.
   */
  remeasure: () => void;
  error: string | null;
}

/**
 * "calibrating": ainda não ouvimos silêncio suficiente para conhecer o ruído
 * deste aparelho. "quiet": a fala está fraca demais para a medida significar
 * alguma coisa. "measured": o número em bandHz vale.
 */
export type BandStatus = "calibrating" | "quiet" | "measured";

/** Quanto tempo sem nenhum som até avisar que o microfone parece mudo. */
const SILENCE_MS = 4000;
/** Acima disto já conta como som: descarta o ruído de fundo do conversor. */
const NOISE_FLOOR = 0.012;
/**
 * Quanto uma faixa precisa superar o ruído do próprio aparelho para contar
 * como conteúdo. Comparar contra o ruído medido, e não contra um valor fixo,
 * é o que torna a leitura independente do volume da fonte: um microfone
 * distante entrega tudo mais baixo, ruído inclusive.
 */
const BAND_OVER_NOISE_DB = 10;
/** Quadros de silêncio necessários antes de confiar no perfil de ruído. */
const CALIBRATION_FRAMES = 30;
/**
 * Nível mínimo da fala para a medida valer. Sussurro não excita as
 * frequências altas, e o resultado diria mais sobre o volume do que sobre o
 * aparelho.
 */
const MIN_LEVEL_FOR_BAND = 0.2;

/**
 * Abre o microfone escolhido só para medir o volume e alimentar o indicador
 * da tela de preparação. É um stream próprio, separado do que a gravação usa.
 */
export function useMicLevel(
  deviceId: string | null,
  enabled: boolean,
  noiseSuppression = true,
  studioMic = false,
): MicLevel {
  const [status, setStatus] = useState<MicStatus>("loading");
  const [level, setLevel] = useState(0);
  const [bandHz, setBandHz] = useState(0);
  const [bandStatus, setBandStatus] = useState<BandStatus>("calibrating");
  const [error, setError] = useState<string | null>(null);
  const smoothed = useRef(0);
  const widest = useRef(0);
  /** Sinaliza ao laço em curso que o perfil de ruído deve ser refeito. */
  const resetSeq = useRef(0);

  const remeasure = useCallback(() => {
    widest.current = 0;
    resetSeq.current += 1;
    setBandHz(0);
    setBandStatus("calibrating");
  }, []);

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
    // Trocar de aparelho recomeça a medida: a banda do anterior não diz nada
    // sobre o novo, e um número velho aqui seria pior que nenhum.
    remeasure();

    void (async () => {
      try {
        stream = await captureMic(deviceId, micProcessing({ noiseSuppression, studioMic }));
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
        const spectrum = new Float32Array(analyser.frequencyBinCount);
        const binHz = context.sampleRate / analyser.fftSize;
        // Perfil de ruído do próprio aparelho, faixa a faixa, aprendido nos
        // trechos de silêncio. É a régua contra a qual a fala é comparada.
        const noise = new Float32Array(analyser.frequencyBinCount).fill(-Infinity);
        let calibrated = 0;
        let seenReset = resetSeq.current;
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
          const currentLevel = Math.min(1, smoothed.current * 6);

          // Recalibrar quando alguém pede outra medida: o ruído aprendido com
          // um aparelho não descreve o próximo.
          if (seenReset !== resetSeq.current) {
            seenReset = resetSeq.current;
            noise.fill(-Infinity);
            calibrated = 0;
          }

          analyser.getFloatFrequencyData(spectrum);

          if (rms <= NOISE_FLOOR) {
            // Silêncio: aprendemos o ruído. Guardamos o maior valor visto em
            // cada faixa, o que deixa a régua conservadora — um estalo isolado
            // levanta o piso e só torna a medida mais exigente, nunca frouxa.
            for (let i = 0; i < spectrum.length; i++) {
              if (spectrum[i]! > noise[i]!) noise[i] = spectrum[i]!;
            }
            calibrated++;
          } else {
            lastSound = now;
            if (calibrated < CALIBRATION_FRAMES) {
              setBandStatus("calibrating");
            } else if (currentLevel < MIN_LEVEL_FOR_BAND) {
              // Fala fraca não excita as frequências altas: medir aqui diria
              // mais sobre o volume do que sobre o aparelho.
              if (widest.current === 0) setBandStatus("quiet");
            } else {
              for (let i = spectrum.length - 1; i >= 0; i--) {
                if (spectrum[i]! < noise[i]! + BAND_OVER_NOISE_DB) continue;
                const hz = i * binHz;
                // Guardamos o maior já visto: uma sílaba grave não deve
                // derrubar a leitura tirada de um "s" bem articulado.
                if (hz > widest.current) {
                  widest.current = hz;
                  setBandHz(hz);
                }
                setBandStatus("measured");
                break;
              }
            }
          }
          setStatus(now - lastSound > SILENCE_MS ? "silent" : "ok");
          setLevel(currentLevel);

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
  }, [deviceId, enabled, noiseSuppression, studioMic, remeasure]);

  return { status, level, bandHz, bandStatus, remeasure, error };
}
