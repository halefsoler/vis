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
  Pause,
  Play,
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
import { useUploads } from "@/components/uploads-provider";
import { uploadBlob } from "@/lib/upload";
import { LiveSetupPanel } from "@/components/live/live-setup-panel";
import { LiveHud } from "@/components/live/live-hud";
import { FaceShapePicker } from "@/components/live/face-shape-picker";
import { LevelBars } from "@/components/live/input-status";
import { LiveResult, type LiveTakeSummary } from "@/components/live/live-result";
import { LiveScript, loadScript, type ScriptItem } from "@/components/live/live-script";
import { LiveCompositor } from "@/lib/live/compositor";
import { AudioMixer, TrackRecorder, pickMimeType } from "@/lib/live/recorder";
import {
  MonitorWindow,
  type MonitorActions,
  type MonitorState,
} from "@/lib/live/monitor-window";
import { useHoldShortcuts } from "@/lib/live/use-hold-shortcuts";
import { useDevices } from "@/lib/live/use-devices";
import { captureCamera, captureMic, captureScreen } from "@/lib/live/devices";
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

export default function LivePage() {
  const [phase, setPhase] = useState<Phase>("setup");
  const [settings, setSettings] = useState<LiveSettings>(() => loadSettings());
  const [layout, setLayout] = useState<LayoutMode>("screen-face");
  const [cuts, setCuts] = useState<LayoutCut[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [take, setTake] = useState<LiveTakeSummary | null>(null);
  const [starting, setStarting] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [sourceLabel, setSourceLabel] = useState<string | null>(null);
  const [systemAudioAvailable, setSystemAudioAvailable] = useState(true);
  const [script, setScript] = useState<ScriptItem[]>(() => loadScript());
  /** Volume de cada fonte durante prévia e gravação. Null quando não existe. */
  const [levels, setLevels] = useState<{ mic: number | null; system: number | null }>({
    mic: null,
    system: null,
  });

  const devices = useDevices();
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

  const screenStream = useRef<MediaStream | null>(null);
  const cameraStream = useRef<MediaStream | null>(null);
  const micStream = useRef<MediaStream | null>(null);
  const mixer = useRef<AudioMixer | null>(null);
  const editedComp = useRef<LiveCompositor | null>(null);
  const fullComp = useRef<LiveCompositor | null>(null);
  const editedRec = useRef<TrackRecorder | null>(null);
  const fullRec = useRef<TrackRecorder | null>(null);
  const monitor = useRef(new MonitorWindow());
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

  /** Retrato do estado que a janela estendida espelha. */
  const monitorState = useMemo<MonitorState>(
    () => ({
      recording: phase === "recording",
      paused,
      elapsedSec: elapsed,
      layout,
      shortcuts: settings.shortcuts,
      holdKey: hold.key,
      holdProgress: hold.progress,
      face: faceRef.current,
      micOn: settings.micEnabled,
      systemOn: settings.systemAudioEnabled,
      systemAvailable: systemAudioAvailable,
      sourceLabel,
      script,
      finishing,
      micDeviceId: settings.micDeviceId,
      cameraDeviceId: settings.cameraDeviceId,
      mics: devices.mics,
      cameras: devices.cameras,
    }),
    [
      phase,
      paused,
      elapsed,
      layout,
      settings,
      hold.key,
      hold.progress,
      systemAudioAvailable,
      sourceLabel,
      script,
      finishing,
      devices,
    ],
  );

  const toggleMic = useCallback(() => {
    setSettings((s) => {
      const next = !s.micEnabled;
      mixer.current?.setMicEnabled(next);
      return { ...s, micEnabled: next };
    });
  }, []);

  const toggleSystemAudio = useCallback(() => {
    setSettings((s) => {
      const next = !s.systemAudioEnabled;
      mixer.current?.setSystemEnabled(next);
      return { ...s, systemAudioEnabled: next };
    });
  }, []);

  /** Ações que a janela estendida dispara de volta na aba principal. */
  const monitorActions = useRef<MonitorActions>({
    onPickLayout: (l) => commitLayout(l),
    onFaceChange: (changes) =>
      setSettings((s) => ({
        ...s,
        ...(changes.shape !== undefined ? { faceShape: changes.shape } : {}),
        ...(changes.size !== undefined ? { faceSize: changes.size } : {}),
        ...(changes.radius !== undefined ? { faceRadius: changes.radius } : {}),
        ...(changes.mode !== undefined ? { faceMode: changes.mode } : {}),
        ...(changes.side !== undefined ? { faceSide: changes.side } : {}),
      })),
    onToggleMic: () => toggleMic(),
    onToggleSystemAudio: () => toggleSystemAudio(),
    onToggleScriptItem: (id) =>
      setScript((items) => items.map((i) => (i.id === id ? { ...i, done: !i.done } : i))),
    onStartRecording: () => {},
    onTogglePause: () => {},
    onFinish: () => {},
    onClosePreview: () => {},
    onPickMic: () => {},
    onPickCamera: () => {},
  });
  // As closures acima capturam versões antigas; renovamos a cada render.
  monitorActions.current.onPickLayout = (l) => commitLayout(l);
  monitorActions.current.onToggleMic = toggleMic;
  monitorActions.current.onToggleSystemAudio = toggleSystemAudio;
  monitorActions.current.onStartRecording = () => beginRecordingRef.current();
  monitorActions.current.onTogglePause = () => togglePauseRef.current();
  monitorActions.current.onFinish = () => void finishRef.current();
  monitorActions.current.onClosePreview = () => cancelPreviewRef.current();
  monitorActions.current.onPickMic = (id) => void switchMicRef.current(id);
  monitorActions.current.onPickCamera = (id) => void switchCameraRef.current(id);

  // A janela é DOM fora do React: espelhamos o estado a cada mudança.
  const monitorStateRef = useRef(monitorState);
  monitorStateRef.current = monitorState;
  useEffect(() => {
    monitor.current.update(monitorState);
  }, [monitorState]);

  // Medidores de áudio: leitura própria, fora do estado espelhado, porque roda
  // muitas vezes por segundo e só precisa repintar as barras.
  useEffect(() => {
    if (phase !== "ready" && phase !== "recording") return;
    const id = setInterval(() => {
      const current = mixer.current?.levels() ?? { mic: null, system: null };
      setLevels(current);
      monitor.current.setLevels(current.mic, current.system);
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
    monitor.current.markIdle(
      "Sem sinal. Volte ao estúdio e abra a prévia para trazer a imagem de volta para cá.",
    );
  }, []);

  const finish = useCallback(async () => {
    if (!editedRec.current || !fullRec.current || finishing) return;
    setFinishing(true);
    const durationSec = elapsedNow();
    const edited = editedRec.current;
    const full = fullRec.current;
    editedRec.current = null;
    fullRec.current = null;
    try {
      const [editedBlob, fullBlob] = await Promise.all([edited.stop(), full.stop()]);
      releaseAll();
      setTake({ edited: editedBlob, full: fullBlob, durationSec, cuts });
      setPhase("done");
    } catch {
      toast({ variant: "destructive", description: "Falha ao finalizar a gravação." });
    } finally {
      setFinishing(false);
    }
  }, [cuts, elapsedNow, finishing, releaseAll, toast]);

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

      const mic = await captureMic(settings.micDeviceId);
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
      });
      // O arquivo completo ignora as transições: rosto sempre no quadro.
      const full = new LiveCompositor({
        getLayout: () => "screen-face",
        getFace: () => faceRef.current,
        getWaveform: waveform,
      });
      for (const comp of [edited, full]) {
        comp.setScreenStream(screen);
        comp.setFaceStream(camera);
        comp.start();
      }
      editedComp.current = edited;
      fullComp.current = full;

      if (!monitor.current.open(
          edited.captureStream(),
          monitorStateRef.current,
          monitorActions.current,
        )) {
        toast({
          description:
            "O navegador bloqueou a janela da prévia. Libere pop-ups para este site e use Reabrir prévia.",
        });
      }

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

  const togglePause = () => {
    if (paused) {
      pausedTotal.current += performance.now() - pausedAt.current;
      pausedAt.current = 0;
      editedRec.current?.resume();
      fullRec.current?.resume();
      setPaused(false);
    } else {
      pausedAt.current = performance.now();
      editedRec.current?.pause();
      fullRec.current?.pause();
      setPaused(true);
    }
  };

  /**
   * Troca a câmera sem parar nada: o compositor lê o elemento de vídeo a cada
   * quadro, então basta apontá-lo para o novo stream.
   */
  const switchCamera = async (deviceId: string | null) => {
    setSettings((s) => ({ ...s, cameraDeviceId: deviceId }));
    if (phaseRef.current === "setup") return;
    try {
      const stream = await captureCamera(deviceId);
      cameraStream.current?.getTracks().forEach((t) => t.stop());
      cameraStream.current = stream;
      editedComp.current?.setFaceStream(stream);
      fullComp.current?.setFaceStream(stream);
    } catch {
      toast({ variant: "destructive", description: "Não foi possível abrir esta câmera." });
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
      const stream = await captureMic(deviceId);
      micStream.current?.getTracks().forEach((t) => t.stop());
      micStream.current = stream;
      mixer.current?.setMicStream(stream, settings.micEnabled);
    } catch {
      toast({ variant: "destructive", description: "Não foi possível abrir este microfone." });
    }
  };

  // A janela estendida guarda as ações numa ref; estas espelham sempre a
  // versão atual das funções, que mudam a cada render.
  const beginRecordingRef = useRef(() => {});
  const togglePauseRef = useRef(() => {});
  const cancelPreviewRef = useRef(() => {});
  const switchMicRef = useRef<(id: string | null) => Promise<void> | void>(() => {});
  const switchCameraRef = useRef<(id: string | null) => Promise<void> | void>(() => {});
  beginRecordingRef.current = beginRecording;
  togglePauseRef.current = togglePause;
  cancelPreviewRef.current = cancelPreview;
  switchMicRef.current = switchMic;
  switchCameraRef.current = switchCamera;

  /** Manda a gravação para a fila de upload e abre o editor quando terminar. */
  const exportAsProject = (blob: Blob, title: string, durationSec: number) => {
    startJob(title, async ({ setStep, setProgress, signal }) => {
      setStep("Enviando gravação...");
      setProgress(0);
      const videoUrl = await uploadBlob(blob, `${title}.webm`, blob.type || "video/webm", {
        signal,
        onProgress: setProgress,
      });

      setStep("Criando projeto...");
      setProgress(undefined);
      const vid = await createVideo.mutateAsync({
        // A duração vem do relógio da gravação: o WebM do MediaRecorder não
        // traz duração confiável nos metadados.
        data: { title, videoUrl, durationSec: Math.round(durationSec) },
      });
      queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() });
      queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
      toast({ description: `Projeto "${title}" pronto para receber interações.` });
      return `/editor/${vid.id}`;
    });
    toast({ description: "Envio em segundo plano. Você pode continuar usando o estúdio." });
  };

  const discard = () => {
    setTake(null);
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
                <p className="text-sm font-medium">Prévia aberta. Nada está sendo gravado.</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Arraste a janela da prévia para o segundo monitor, teste as trocas de
                  layout e a forma do rosto. Quando estiver do jeito que você quer, aperte
                  o play.
                </p>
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
                  <p className="text-xs text-muted-foreground flex items-center gap-2">
                    <Monitor className="w-3.5 h-3.5" />
                    Gravando: {sourceLabel}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {phase === "ready" ? (
                    <>
                      <Button onClick={beginRecording} className="gap-2">
                        <Play className="w-4 h-4" />
                        Gravar
                      </Button>
                      <Button onClick={cancelPreview} variant="outline" className="gap-2">
                        <X className="w-4 h-4" />
                        Fechar prévia
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button onClick={togglePause} variant="outline" className="gap-2">
                        {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                        {paused ? "Retomar" : "Pausar"}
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
                        Encerrar
                      </Button>
                    </>
                  )}
                  <Button
                    variant="ghost"
                    className="gap-2"
                    onClick={() => {
                      const comp = editedComp.current;
                      if (comp) {
                        monitor.current.open(
                          comp.captureStream(),
                          monitorStateRef.current,
                          monitorActions.current,
                        );
                      }
                    }}
                  >
                    <MonitorPlay className="w-4 h-4" />
                    Reabrir prévia
                  </Button>
                </div>
              </div>

              <aside className="space-y-4">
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

                <LiveScript items={script} onChange={setScript} readOnly />
              </aside>
            </div>
          </div>
        )}

        {phase === "done" && take && (
          <LiveResult
            take={take}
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
