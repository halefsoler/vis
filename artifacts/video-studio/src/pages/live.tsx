import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  useCreateVideo,
  getListVideosQueryKey,
  getGetSummaryQueryKey,
} from "@workspace/api-client-react";
import {
  ArrowLeft,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  MonitorPlay,
  MonitorUp,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useCursor } from "@/components/cursor-provider";
import { useUploads } from "@/components/uploads-provider";
import { uploadBlob } from "@/lib/upload";
import { captureFirstFrame } from "@/lib/video-metadata";
import { LiveSetupPanel } from "@/components/live/live-setup-panel";
import { LiveHud } from "@/components/live/live-hud";
import { FaceShapePicker } from "@/components/live/face-shape-picker";
import { LevelBars } from "@/components/live/input-status";
import { LiveResult, type LiveScene } from "@/components/live/live-result";
import { SceneReview } from "@/components/live/scene-review";
import { LiveScript, loadScript, type ScriptItem } from "@/components/live/live-script";
import { LiveCompositor } from "@/lib/live/compositor";
import { AudioMixer, TrackRecorder, pickMimeType } from "@/lib/live/recorder";
import { useHoldShortcuts } from "@/lib/live/use-hold-shortcuts";
import { useDevices } from "@/lib/live/use-devices";
import {
  captureCamera,
  captureMic,
  captureScreen,
  describeCameraError,
  micProcessing,
} from "@/lib/live/devices";
import { loadSettings, saveSettings } from "@/lib/live/settings-storage";
import {
  type FaceStyle,
  type LayoutCut,
  type LayoutMode,
  type LiveSettings,
} from "@/lib/live/types";

/**
 * "ready" é o ensaio: câmera, tela e monitor já no ar, com as trocas de layout
 * funcionando, mas sem nada sendo gravado até o play.
 */
type Phase = "setup" | "ready" | "recording" | "done";

function formatClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * Gera e envia a capa da gravação. Devolve null em qualquer falha: a capa é
 * acessório, e perder a gravação inteira por causa dela seria desproporcional.
 */
async function captureThumbnail(
  blob: Blob,
  title: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const frame = await captureFirstFrame(objectUrl);
    if (!frame) return null;
    return await uploadBlob(frame, `${title}.jpg`, "image/jpeg", { signal });
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function LivePage() {
  const [phase, setPhase] = useState<Phase>("setup");
  const [settings, setSettings] = useState<LiveSettings>(() => loadSettings());
  const [layout, setLayout] = useState<LayoutMode>("screen-face");
  const [cuts, setCuts] = useState<LayoutCut[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [scenes, setScenes] = useState<LiveScene[]>([]);
  const [starting, setStarting] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [sourceLabel, setSourceLabel] = useState<string | null>(null);
  const [systemAudioAvailable, setSystemAudioAvailable] = useState(true);
  const [switchingScreen, setSwitchingScreen] = useState(false);
  const [script, setScript] = useState<ScriptItem[]>(() => loadScript());
  /** Volume de cada fonte durante prévia e gravação. Null quando não existe. */
  const [levels, setLevels] = useState<{ mic: number | null; system: number | null }>({
    mic: null,
    system: null,
  });

  const devices = useDevices();
  /** Total já guardado em cenas, usado no aviso e na janela estendida. */
  const savedSec = scenes.reduce((sum, scene) => sum + scene.durationSec, 0);

  const { toast } = useToast();
  const { startJob } = useUploads();
  const createVideo = useCreateVideo();
  const queryClient = useQueryClient();

  const previewRef = useRef<HTMLVideoElement>(null);

  // Refs para o que vive fora do ciclo do React: streams, canvas e gravadores.
  const layoutRef = useRef(layout);
  const phaseRef = useRef(phase);
  layoutRef.current = layout;
  phaseRef.current = phase;

  // O compositor lê isto a cada quadro: mudanças aparecem na hora na prévia.
  const faceRef = useRef<FaceStyle>({
    shape: settings.faceShape,
    size: settings.faceSize,
    radius: settings.faceRadius,
    mode: settings.faceMode,
    side: settings.faceSide,
  });
  faceRef.current = {
    shape: settings.faceShape,
    size: settings.faceSize,
    radius: settings.faceRadius,
    mode: settings.faceMode,
    side: settings.faceSide,
  };

  // A onda do layout de áudio usa a cor de ponteiro escolhida pelo usuário:
  // a gravação sai com a mesma identidade do estúdio dele.
  const { color: accentColor } = useCursor();
  const accentRef = useRef(accentColor);
  accentRef.current = accentColor;

  const screenStream = useRef<MediaStream | null>(null);
  const cameraStream = useRef<MediaStream | null>(null);
  const micStream = useRef<MediaStream | null>(null);
  const mixer = useRef<AudioMixer | null>(null);
  const editedComp = useRef<LiveCompositor | null>(null);
  const fullComp = useRef<LiveCompositor | null>(null);
  const editedRec = useRef<TrackRecorder | null>(null);
  const fullRec = useRef<TrackRecorder | null>(null);
  const startedAt = useRef(0);
  const pausedTotal = useRef(0);
  const pausedAt = useRef(0);

  /** Segundos de gravação já decorridos, descontando o tempo em pausa. */
  const elapsedNow = useCallback(() => {
    if (!startedAt.current) return 0;
    const frozen = pausedAt.current ? performance.now() - pausedAt.current : 0;
    return (performance.now() - startedAt.current - pausedTotal.current - frozen) / 1000;
  }, []);

  const commitLayout = useCallback(
    (next: LayoutMode) => {
      setLayout(next);
      if (phaseRef.current === "recording") {
        setCuts((prev) => [...prev, { layout: next, atSec: elapsedNow() }]);
      }
    },
    [elapsedNow],
  );

  // Os atalhos já valem no ensaio, para o usuário treinar as transições.
  const hold = useHoldShortcuts({
    shortcuts: settings.shortcuts,
    holdMs: settings.holdMs,
    enabled: (phase === "ready" || phase === "recording") && !paused,
    onCommit: commitLayout,
  });

  // Preferências sobrevivem à sessão: atalhos, rosto, tempo e dispositivos.
  useEffect(() => saveSettings(settings), [settings]);

  // Relógio da gravação.
  useEffect(() => {
    if (phase !== "recording") return;
    const id = setInterval(() => setElapsed(elapsedNow()), 250);
    return () => clearInterval(id);
  }, [phase, elapsedNow]);

  // Medidores de áudio: leitura própria, fora do estado espelhado, porque roda
  // muitas vezes por segundo e só precisa repintar as barras.
  useEffect(() => {
    if (phase !== "ready" && phase !== "recording") return;
    const id = setInterval(() => {
      const current = mixer.current?.levels() ?? { mic: null, system: null };
      setLevels(current);
    }, 60);
    return () => clearInterval(id);
  }, [phase]);

  // O <video> da prévia só existe depois que a fase muda; ligar o stream antes
  // não teria efeito, porque a referência ainda seria nula.
  useEffect(() => {
    if (phase !== "ready" && phase !== "recording") return;
    const comp = editedComp.current;
    const el = previewRef.current;
    if (!comp || !el) return;
    el.srcObject = comp.captureStream();
    void el.play().catch(() => {});
  }, [phase]);

  /**
   * Solta câmera, tela e microfone. A janela da prévia fica de pé: o usuário
   * já a posicionou no segundo monitor, e fechá-la a cada gravação obrigaria a
   * arrastar tudo de novo.
   */
  const releaseAll = useCallback(() => {
    [screenStream, cameraStream, micStream].forEach((ref) => {
      ref.current?.getTracks().forEach((t) => t.stop());
      ref.current = null;
    });
    editedComp.current?.stop();
    fullComp.current?.stop();
    editedComp.current = null;
    fullComp.current = null;
    mixer.current?.close();
    mixer.current = null;
  }, []);

  /**
   * Fecha os gravadores e devolve a cena pronta. Não mexe em câmera, tela nem
   * mixagem: elas continuam vivas para a próxima cena.
   */
  const closeScene = useCallback(async (): Promise<LiveScene | null> => {
    const edited = editedRec.current;
    const full = fullRec.current;
    if (!edited || !full) return null;
    editedRec.current = null;
    fullRec.current = null;

    const durationSec = elapsedNow();
    const [editedBlob, fullBlob] = await Promise.all([edited.stop(), full.stop()]);
    return {
      id: crypto.randomUUID(),
      edited: editedBlob,
      full: fullBlob,
      durationSec,
      cuts,
    };
  }, [cuts, elapsedNow]);

  /**
   * Pausa que vira ponto de salvamento: o que foi gravado até aqui fica
   * guardado como cena, e a próxima gravação começa do zero. Errar a cena
   * seguinte deixa de custar a gravação inteira.
   */
  const pauseAndSaveScene = useCallback(async () => {
    if (finishing) return;
    setFinishing(true);
    try {
      const scene = await closeScene();
      if (scene) setScenes((prev) => [...prev, scene]);
      startedAt.current = 0;
      setElapsed(0);
      setPaused(false);
      // Volta ao ensaio: imagem no ar, nada sendo gravado.
      setPhase("ready");
    } catch {
      toast({ variant: "destructive", description: "Falha ao salvar a cena." });
    } finally {
      setFinishing(false);
    }
  }, [closeScene, finishing, toast]);

  /** Descarta a última cena salva e grava de novo só ela. */
  const reRecordLastScene = useCallback(() => {
    setScenes((prev) => prev.slice(0, -1));
  }, []);

  const finish = useCallback(async () => {
    if (finishing) return;
    setFinishing(true);
    try {
      // Encerrar durante uma gravação fecha a cena em curso antes de sair.
      const scene = await closeScene();
      const all = scene ? [...scenes, scene] : scenes;
      if (all.length === 0) {
        toast({ description: "Nenhuma cena gravada." });
        return;
      }
      releaseAll();
      setScenes(all);
      setPhase("done");
    } catch {
      toast({ variant: "destructive", description: "Falha ao finalizar a gravação." });
    } finally {
      setFinishing(false);
    }
  }, [closeScene, finishing, releaseAll, scenes, toast]);

  // Solta câmera, microfone e compartilhamento ao sair da página.
  useEffect(() => releaseAll, [releaseAll]);

  /** Liga tudo e abre o monitor, sem gravar: é o ensaio. */
  const openPreview = async () => {
    setStarting(true);
    try {
      // O navegador abre aqui a caixa nativa de tela inteira / janela / aba.
      const screen = await captureScreen(settings.systemAudioEnabled);
      screenStream.current = screen;

      const videoTrack = screen.getVideoTracks()[0];
      setSourceLabel(videoTrack?.label || "Fonte selecionada");
      // O usuário pode encerrar pelo aviso de compartilhamento do navegador.
      if (videoTrack) videoTrack.onended = () => void finishRef.current();

      const camera = await captureCamera(settings.cameraDeviceId);
      cameraStream.current = camera;

      const mic = await captureMic(settings.micDeviceId, micProcessing(settings));
      micStream.current = mic;

      const audio = new AudioMixer();
      audio.setMicStream(mic, settings.micEnabled);
      if (settings.systemAudioEnabled) audio.setSystemStream(screen, true);
      await audio.resume();
      mixer.current = audio;
      setSystemAudioAvailable(!settings.systemAudioEnabled || audio.hasSystemAudio);

      const waveform = () => audio.waveform();
      const edited = new LiveCompositor({
        getLayout: () => layoutRef.current,
        getFace: () => faceRef.current,
        getWaveform: waveform,
        getAccent: () => accentRef.current,
      });
      // O arquivo completo ignora as transições: rosto sempre no quadro.
      const full = new LiveCompositor({
        getLayout: () => "screen-face",
        getFace: () => faceRef.current,
        getWaveform: waveform,
        getAccent: () => accentRef.current,
      });
      for (const comp of [edited, full]) {
        comp.setScreenStream(screen);
        comp.setFaceStream(camera);
        comp.start();
      }
      editedComp.current = edited;
      fullComp.current = full;

      setPhase("ready");
    } catch (err) {
      releaseAll();
      const message =
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "Permissão negada. Libere tela, câmera e microfone para gravar."
          : err instanceof Error
            ? err.message
            : "Não foi possível iniciar a gravação.";
      toast({ variant: "destructive", description: message });
    } finally {
      setStarting(false);
    }
  };

  // `onended` do compartilhamento é registrado antes de `finish` existir na
  // closure do próximo render; a ref mantém sempre a versão atual.
  const finishRef = useRef(finish);
  finishRef.current = finish;

  /** Play: só aqui os gravadores nascem e o relógio começa. */
  const beginRecording = () => {
    const edited = editedComp.current;
    const full = fullComp.current;
    const audio = mixer.current;
    if (!edited || !full || !audio) return;

    const mimeType = pickMimeType();
    const withAudio = (stream: MediaStream) => {
      const track = audio.track;
      // Clonado por gravador: uma faixa não pode alimentar dois destinos.
      if (track) stream.addTrack(track.clone());
      return stream;
    };
    editedRec.current = new TrackRecorder(withAudio(edited.captureStream()), mimeType);
    fullRec.current = new TrackRecorder(withAudio(full.captureStream()), mimeType);

    startedAt.current = performance.now();
    pausedTotal.current = 0;
    pausedAt.current = 0;
    setElapsed(0);
    setCuts([{ layout: layoutRef.current, atSec: 0 }]);
    editedRec.current.start();
    fullRec.current.start();
    setPhase("recording");
  };

  /** Fecha o ensaio sem ter gravado nada. */
  const cancelPreview = () => {
    releaseAll();
    setSourceLabel(null);
    setPhase("setup");
  };

  /**
   * Troca a câmera sem parar nada: o compositor lê o elemento de vídeo a cada
   * quadro, então basta apontá-lo para o novo stream.
   */
  const switchCamera = async (deviceId: string | null) => {
    const previous = settings.cameraDeviceId;
    setSettings((s) => ({ ...s, cameraDeviceId: deviceId }));
    if (phaseRef.current === "setup") return;
    try {
      const stream = await captureCamera(deviceId);
      cameraStream.current?.getTracks().forEach((t) => t.stop());
      cameraStream.current = stream;
      editedComp.current?.setFaceStream(stream);
      fullComp.current?.setFaceStream(stream);
    } catch (err) {
      // Volta para o aparelho anterior: manter a escolha quebrada no seletor
      // daria a impressão de que a câmera nova está no ar quando não está.
      setSettings((s) => ({ ...s, cameraDeviceId: previous }));
      const isPhone = devices.cameras.find((c) => c.deviceId === deviceId)?.isPhone ?? false;
      toast({ variant: "destructive", description: describeCameraError(err, isPhone) });
    }
  };

  /**
   * Troca a tela, janela ou aba compartilhada sem interromper nada.
   *
   * Funciona durante a gravação porque o compositor lê o elemento de vídeo a
   * cada quadro e o que os gravadores recebem é o canvas, não a captura. O
   * corte aparece no arquivo como uma troca de cena.
   *
   * A ordem importa: só soltamos o compartilhamento anterior depois que o novo
   * chega. Ao contrário, cancelar a caixa de seleção deixaria a gravação sem
   * imagem nenhuma.
   */
  const switchScreen = async () => {
    if (switchingScreen) return;
    setSwitchingScreen(true);
    try {
      const screen = await captureScreen(settings.systemAudioEnabled);
      const previous = screenStream.current;

      screenStream.current = screen;
      editedComp.current?.setScreenStream(screen);
      fullComp.current?.setScreenStream(screen);

      const videoTrack = screen.getVideoTracks()[0];
      setSourceLabel(videoTrack?.label || "Fonte selecionada");
      if (videoTrack) videoTrack.onended = () => void finishRef.current();

      // O áudio do sistema pertence à captura: ele vem junto da fonte nova, e
      // o da anterior morre com ela.
      if (settings.systemAudioEnabled && mixer.current) {
        mixer.current.setSystemStream(screen, true);
        setSystemAudioAvailable(mixer.current.hasSystemAudio);
      }

      // A faixa antiga tinha o aviso de encerramento: limpamos antes de parar,
      // senão soltá-la terminaria a gravação inteira.
      previous?.getVideoTracks().forEach((t) => {
        t.onended = null;
      });
      previous?.getTracks().forEach((t) => t.stop());
    } catch (err) {
      // Cancelar a caixa de seleção é uso normal, não erro: seguimos com a
      // fonte que já estava no ar.
      if (!(err instanceof DOMException && err.name === "NotAllowedError")) {
        toast({ variant: "destructive", description: "Não foi possível trocar a fonte." });
      }
    } finally {
      setSwitchingScreen(false);
    }
  };

  /**
   * Troca o microfone sem cortar a gravação: religamos a fonte na mesma
   * mixagem, e a faixa que os gravadores já receberam continua a mesma.
   */
  const switchMic = async (deviceId: string | null) => {
    setSettings((s) => ({ ...s, micDeviceId: deviceId }));
    if (phaseRef.current === "setup") return;
    try {
      const stream = await captureMic(deviceId, micProcessing(settings));
      micStream.current?.getTracks().forEach((t) => t.stop());
      micStream.current = stream;
      mixer.current?.setMicStream(stream, settings.micEnabled);
    } catch {
      toast({ variant: "destructive", description: "Não foi possível abrir este microfone." });
    }
  };

  const toggleMic = () => {
    setSettings((s) => {
      const next = !s.micEnabled;
      mixer.current?.setMicEnabled(next);
      return { ...s, micEnabled: next };
    });
  };

  const toggleSystemAudio = () => {
    setSettings((s) => {
      const next = !s.systemAudioEnabled;
      mixer.current?.setSystemEnabled(next);
      return { ...s, systemAudioEnabled: next };
    });
  };

  /** Manda a gravação para a fila de upload e abre o editor quando terminar. */
  const exportAsProject = (
    blob: Blob,
    title: string,
    durationSec: number,
    source: "live" | "upload",
  ) => {
    startJob(title, async ({ setStep, setProgress, signal }) => {
      // Um quadro da própria gravação vira a capa. Sem isso, a lista de Lives
      // fica com cartões cinzas indistinguíveis entre si.
      setStep("Gerando miniatura...");
      setProgress(undefined);
      const thumbnailUrl = await captureThumbnail(blob, title, signal);

      setStep("Enviando gravação...");
      setProgress(0);
      const extension = blob.type.includes("mp4") ? "mp4" : "webm";
      const videoUrl = await uploadBlob(
        blob,
        `${title}.${extension}`,
        blob.type || "video/webm",
        { signal, onProgress: setProgress },
      );

      setStep("Criando projeto...");
      setProgress(undefined);
      const vid = await createVideo.mutateAsync({
        // A duração vem do relógio da gravação: o WebM do MediaRecorder não
        // traz duração confiável nos metadados.
        data: {
          title,
          videoUrl,
          durationSec: Math.round(durationSec),
          source,
          ...(thumbnailUrl ? { thumbnailUrl } : {}),
        },
      });
      queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() });
      queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
      toast({
        description:
          source === "live"
            ? `"${title}" salvo em Lives.`
            : `Projeto "${title}" pronto para receber interações.`,
      });
      return source === "live" ? "/lives" : `/editor/${vid.id}`;
    });
    toast({ description: "Envio em segundo plano. Você pode continuar usando o estúdio." });
  };

  const discard = () => {
    setScenes([]);
    setCuts([]);
    setElapsed(0);
    setPaused(false);
    setSourceLabel(null);
    setPhase("setup");
  };

  const micOn = settings.micEnabled;
  const sysOn = settings.systemAudioEnabled && systemAudioAvailable;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="h-14 border-b border-border flex items-center gap-3 px-4">
        <Link href="/">
          <Button variant="ghost" size="sm" className="gap-2">
            <ArrowLeft className="w-4 h-4" />
            Projetos
          </Button>
        </Link>
        <span className="text-sm font-medium flex items-center gap-2">
          <MonitorPlay className="w-4 h-4 text-primary" />
          Live
        </span>
      </header>

      <main className="max-w-6xl mx-auto p-6">
        {phase === "setup" && (
          <LiveSetupPanel
            settings={settings}
            onChange={setSettings}
            onStart={openPreview}
            starting={starting}
            script={script}
            onScriptChange={setScript}
          />
        )}

        {(phase === "ready" || phase === "recording") && (
          <div className="space-y-4">
            {phase === "ready" ? (
              <div className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-3">
                {scenes.length === 0 ? (
                  <>
                    <p className="text-sm font-medium">Prévia aberta. Nada está sendo gravado.</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Teste as trocas de layout e a forma do rosto. Quando estiver do jeito
                      que você quer, aperte o play.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-medium">
                      {scenes.length} cena{scenes.length === 1 ? "" : "s"} salva
                      {scenes.length === 1 ? "" : "s"} · {formatClock(savedSec)} gravados
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Grave a próxima cena, ou regrave a última sem perder as anteriores.
                    </p>
                  </>
                )}
              </div>
            ) : null}

            <LiveHud
              shortcuts={settings.shortcuts}
              active={layout}
              holdKey={hold.key}
              holdProgress={hold.progress}
              elapsedSec={elapsed}
              paused={paused}
              recording={phase === "recording"}
              onPick={commitLayout}
            />

            <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
              <div className="space-y-3">
                <div className="relative rounded-xl overflow-hidden border border-border bg-black aspect-video w-full">
                  <video
                    ref={previewRef}
                    muted
                    playsInline
                    className="w-full h-full object-contain"
                  />
                  {hold.key && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                      <div className="text-center text-white">
                        <div className="text-5xl font-mono font-bold">{hold.key}</div>
                        <div className="mt-3 w-40 h-1.5 rounded-full bg-white/20 overflow-hidden">
                          <div
                            className="h-full bg-primary"
                            style={{ width: `${hold.progress * 100}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {sourceLabel && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs text-muted-foreground flex items-center gap-2">
                      <Monitor className="w-3.5 h-3.5" />
                      Gravando: {sourceLabel}
                    </p>
                    {/* Trocar a fonte aqui evita voltar à preparação, que
                        derrubaria as cenas já gravadas. */}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-xs gap-1.5"
                      onClick={() => void switchScreen()}
                      disabled={switchingScreen}
                    >
                      {switchingScreen ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <MonitorUp className="w-3 h-3" />
                      )}
                      Trocar fonte
                    </Button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {phase === "ready" ? (
                    <>
                      <Button onClick={beginRecording} className="gap-2">
                        <Play className="w-4 h-4" />
                        {scenes.length === 0 ? "Gravar" : "Gravar próxima cena"}
                      </Button>
                      {scenes.length > 0 && (
                        <>
                          <Button
                            onClick={reRecordLastScene}
                            variant="outline"
                            className="gap-2"
                          >
                            <RotateCcw className="w-4 h-4" />
                            Regravar a última
                          </Button>
                          <Button
                            onClick={() => void finish()}
                            variant="destructive"
                            className="gap-2"
                            disabled={finishing}
                          >
                            <Square className="w-4 h-4" />
                            Renderizar
                          </Button>
                        </>
                      )}
                      <Button onClick={cancelPreview} variant="outline" className="gap-2">
                        <X className="w-4 h-4" />
                        Fechar prévia
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        onClick={() => void pauseAndSaveScene()}
                        variant="outline"
                        className="gap-2"
                        disabled={finishing}
                        title="Guarda o que foi gravado até aqui como uma cena"
                      >
                        <Pause className="w-4 h-4" />
                        Pausar e salvar cena
                      </Button>
                      <Button
                        onClick={() => void finish()}
                        variant="destructive"
                        className="gap-2"
                        disabled={finishing}
                      >
                        {finishing ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                        Renderizar
                      </Button>
                    </>
                  )}
                </div>
              </div>

              <aside className="space-y-4">
                {phase === "ready" && scenes.length > 0 && (
                  <SceneReview
                    scene={scenes[scenes.length - 1]!}
                    index={scenes.length}
                    total={scenes.length}
                    onReRecord={reRecordLastScene}
                  />
                )}

                <FaceShapePicker
                  compact
                  settings={settings}
                  onChange={(changes) => setSettings((s) => ({ ...s, ...changes }))}
                />

                <div className="rounded-lg border border-border p-3 space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">Entradas</p>
                  <Select
                    value={settings.micDeviceId ?? "default"}
                    onValueChange={(v) => void switchMic(v === "default" ? null : v)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Microfone" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="default">Microfone padrão</SelectItem>
                      {devices.mics.map((d) => (
                        <SelectItem key={d.deviceId} value={d.deviceId} className="text-xs">
                          {d.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={settings.cameraDeviceId ?? "default"}
                    onValueChange={(v) => void switchCamera(v === "default" ? null : v)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Câmera" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="default">Câmera padrão</SelectItem>
                      {devices.cameras.map((d) => (
                        <SelectItem key={d.deviceId} value={d.deviceId} className="text-xs">
                          {d.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground leading-snug">
                    Pode trocar durante a gravação: a faixa gravada não é interrompida.
                  </p>
                </div>

                <div className="rounded-lg border border-border p-3 space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">Áudio</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col items-center gap-1.5">
                      <LevelBars level={levels.mic} absentNote="sem microfone" stacked />
                      <Button
                        variant={micOn ? "secondary" : "outline"}
                        size="sm"
                        className="w-full gap-1.5 text-xs px-2"
                        onClick={toggleMic}
                      >
                        {micOn ? (
                          <Mic className="w-3.5 h-3.5" />
                        ) : (
                          <MicOff className="w-3.5 h-3.5 text-muted-foreground" />
                        )}
                        Microfone
                      </Button>
                    </div>

                    <div className="flex flex-col items-center gap-1.5">
                      <LevelBars level={levels.system} absentNote="não veio" stacked />
                      <Button
                        variant={sysOn ? "secondary" : "outline"}
                        size="sm"
                        className="w-full gap-1.5 text-xs px-2"
                        disabled={!systemAudioAvailable}
                        onClick={toggleSystemAudio}
                      >
                        {sysOn ? (
                          <Volume2 className="w-3.5 h-3.5" />
                        ) : (
                          <VolumeX className="w-3.5 h-3.5 text-muted-foreground" />
                        )}
                        Sistema
                      </Button>
                    </div>
                  </div>
                  {!systemAudioAvailable && (
                    <p className="text-[11px] leading-snug text-amber-500">
                      O navegador não entregou o áudio do sistema para esta fonte. No macOS
                      ele só vem quando você compartilha uma aba.
                    </p>
                  )}
                </div>

                {/* Editável também aqui: o roteiro muda de ideia durante a
                    gravação, e os atalhos já ignoram digitação em campos. */}
                <LiveScript items={script} onChange={setScript} />
              </aside>
            </div>
          </div>
        )}

        {phase === "done" && scenes.length > 0 && (
          <LiveResult
            scenes={scenes}
            script={script}
            onScriptChange={setScript}
            onDiscard={discard}
            onExport={exportAsProject}
          />
        )}
      </main>
    </div>
  );
}
