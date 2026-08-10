import { useEffect, useState } from "react";
import {
  Camera,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  Smartphone,
  Volume2,
  VolumeX,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LiveScript, type ScriptItem } from "@/components/live/live-script";
import { FaceShapePicker } from "@/components/live/face-shape-picker";
import { CompositionPreview } from "@/components/live/composition-preview";
import { CameraStatus, MicStatus } from "@/components/live/input-status";
import { ShortcutCapture } from "@/components/live/shortcut-capture";
import { useMicLevel } from "@/lib/live/use-mic-level";
import {
  captureCamera,
  listDevices,
  primeDevicePermission,
  type DeviceOption,
} from "@/lib/live/devices";
import { LAYOUTS, MAX_HOLD_MS, type LayoutMode, type LiveSettings } from "@/lib/live/types";

interface LiveSetupPanelProps {
  settings: LiveSettings;
  onChange: (settings: LiveSettings) => void;
  onStart: () => void;
  starting: boolean;
  script: ScriptItem[];
  onScriptChange: (items: ScriptItem[]) => void;
}

/** Tudo que precisa estar decidido antes de a gravação começar. */
export function LiveSetupPanel({
  settings,
  onChange,
  onStart,
  starting,
  script,
  onScriptChange,
}: LiveSetupPanelProps) {
  const [mics, setMics] = useState<DeviceOption[]>([]);
  const [cameras, setCameras] = useState<DeviceOption[]>([]);
  const [loading, setLoading] = useState(true);
  // A câmera fica aberta durante a preparação para alimentar a prévia composta.
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraLoading, setCameraLoading] = useState(true);
  const mic = useMicLevel(settings.micDeviceId, settings.micEnabled);

  const patch = (changes: Partial<LiveSettings>) => onChange({ ...settings, ...changes });

  const refresh = async () => {
    setLoading(true);
    await primeDevicePermission();
    const { mics: m, cameras: c } = await listDevices();
    setMics(m);
    setCameras(c);
    setLoading(false);
  };

  useEffect(() => {
    void refresh();
    // Aparelhos entram e saem (iPhone por Continuity, fone Bluetooth).
    navigator.mediaDevices.addEventListener("devicechange", refresh);
    return () => navigator.mediaDevices.removeEventListener("devicechange", refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Abre a câmera escolhida para alimentar a prévia composta.
  useEffect(() => {
    let canceled = false;
    let opened: MediaStream | null = null;
    setCameraLoading(true);
    void (async () => {
      try {
        const stream = await captureCamera(settings.cameraDeviceId);
        if (canceled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        opened = stream;
        setCameraStream(stream);
      } catch {
        // Sem câmera disponível: os layouts com rosto avisam na hora de gravar.
        if (!canceled) setCameraStream(null);
      } finally {
        if (!canceled) setCameraLoading(false);
      }
    })();
    return () => {
      canceled = true;
      opened?.getTracks().forEach((t) => t.stop());
    };
  }, [settings.cameraDeviceId]);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold">Gravar Live</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Ao iniciar, o navegador pergunta se você quer compartilhar a tela inteira,
            uma janela específica ou uma aba.
          </p>
        </div>

        <section className="space-y-3">
          <Label className="text-xs uppercase tracking-wide text-muted-foreground">
            Entradas
          </Label>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-sm">Microfone</Label>
              <Select
                value={settings.micDeviceId ?? "default"}
                onValueChange={(v) => patch({ micDeviceId: v === "default" ? null : v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Padrão do sistema" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">Padrão do sistema</SelectItem>
                  {mics.map((d) => (
                    <SelectItem key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-sm">Câmera</Label>
              <Select
                value={settings.cameraDeviceId ?? "default"}
                onValueChange={(v) => patch({ cameraDeviceId: v === "default" ? null : v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Padrão do sistema" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">Padrão do sistema</SelectItem>
                  {cameras.map((d) => (
                    <SelectItem key={d.deviceId} value={d.deviceId}>
                      <span className="flex items-center gap-2">
                        {d.isPhone && <Smartphone className="w-3.5 h-3.5 text-primary" />}
                        {d.label}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" className="gap-2" onClick={refresh}>
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              Atualizar lista
            </Button>
            <span className="text-[11px] text-muted-foreground">
              O iPhone aparece no topo da lista, com ícone de celular.
            </span>
          </div>

          <details className="rounded-lg border border-border p-3">
            <summary className="text-xs cursor-pointer select-none">
              Não estou achando meu iPhone na lista
            </summary>
            <ul className="mt-2 space-y-1.5 text-[11px] text-muted-foreground leading-snug list-disc pl-4">
              <li>
                <strong className="text-foreground">
                  Ele precisa estar bloqueado, parado e na horizontal
                </strong>
                , com a câmera traseira virada para você. Segurando na mão, destravado ou em
                pé, o macOS não ativa o Continuity. É a causa mais comum.
              </li>
              <li>
                No iPhone: Ajustes, Geral, AirPlay e Continuidade, com{" "}
                <strong className="text-foreground">Câmera de Continuidade</strong> ligado.
              </li>
              <li>Wi-Fi e Bluetooth ligados nos dois aparelhos, e mesma conta Apple com verificação em duas etapas.</li>
              <li>
                O iPhone não pode estar sendo usado por outro app (FaceTime, Zoom, Câmera
                aberta).
              </li>
              <li>
                No Mac: Ajustes do Sistema, Privacidade e Segurança, Câmera, com o navegador
                autorizado.
              </li>
              <li>
                <strong className="text-foreground">Sidecar derruba a câmera.</strong> Se o
                iPad estiver como segunda tela, o macOS não deixa o iPhone entrar como
                câmera: são recursos mutuamente exclusivos. Sem uma segunda tela, compartilhe
                uma janela ou aba específica em vez da tela inteira — assim a janela da
                prévia pode ficar ao lado sem aparecer na gravação.
              </li>
              <li>
                Se ainda assim não aparecer, feche e reabra o navegador: ele às vezes cacheia
                a lista de aparelhos de quando foi aberto.
              </li>
            </ul>
          </details>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-lg border border-border p-3 min-h-[60px] flex items-center">
              <MicStatus mic={mic} enabled={settings.micEnabled} />
            </div>
            <div className="rounded-lg border border-border p-3 min-h-[60px] flex items-center">
              <CameraStatus stream={cameraStream} loading={cameraLoading} />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant={settings.micEnabled ? "secondary" : "outline"}
              size="sm"
              className="gap-2"
              onClick={() => patch({ micEnabled: !settings.micEnabled })}
            >
              {settings.micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              Áudio do microfone
            </Button>
            <Button
              variant={settings.systemAudioEnabled ? "secondary" : "outline"}
              size="sm"
              className="gap-2"
              onClick={() => patch({ systemAudioEnabled: !settings.systemAudioEnabled })}
            >
              {settings.systemAudioEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
              Áudio do sistema
            </Button>
          </div>
          <p className="text-[11px] leading-snug text-amber-500/90">
            No macOS o navegador só entrega o áudio do sistema quando você compartilha uma
            aba. Compartilhando a tela inteira, só o microfone é gravado.
          </p>
        </section>

        <section>
          <FaceShapePicker settings={settings} onChange={patch} />
          <p className="text-[11px] text-muted-foreground mt-2">
            Você vê o resultado real na prévia, e pode ajustar tudo isso por lá também.
          </p>
        </section>

        <section className="space-y-3">
          <Label className="text-xs uppercase tracking-wide text-muted-foreground">
            Atalhos de layout
          </Label>
          <div className="space-y-2">
            {settings.shortcuts.map((slot, index) => (
              <div key={index} className="flex items-center gap-3">
                <div className="w-24 shrink-0">
                  <ShortcutCapture
                    binding={slot}
                    taken={settings.shortcuts.filter((_, i) => i !== index)}
                    onChange={(binding) => {
                      const next = settings.shortcuts.map((s, i) =>
                        i === index ? { ...s, ...binding } : s,
                      );
                      patch({ shortcuts: next });
                    }}
                  />
                </div>
                <Select
                  value={slot.layout}
                  onValueChange={(v) => {
                    const next = settings.shortcuts.map((s, i) =>
                      i === index ? { ...s, layout: v as LayoutMode } : s,
                    );
                    patch({ shortcuts: next });
                  }}
                >
                  <SelectTrigger className="flex-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LAYOUTS.map((l) => (
                      <SelectItem key={l.value} value={l.value}>
                        {l.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <Label className="text-sm">Tempo de pressão</Label>
              <span className="text-sm font-mono text-muted-foreground">
                {(settings.holdMs / 1000).toFixed(1)}s
              </span>
            </div>
            <Slider
              value={[settings.holdMs]}
              min={0}
              max={MAX_HOLD_MS}
              step={250}
              onValueChange={([v]) => patch({ holdMs: v ?? 0 })}
            />
            <p className="text-[11px] text-muted-foreground">
              Quanto tempo a tecla precisa ficar segurada para a troca valer. Em zero, a
              troca é imediata.
            </p>
          </div>
        </section>

        <Button size="lg" className="gap-2" onClick={onStart} disabled={starting}>
          {starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
          Escolher tela e abrir prévia
        </Button>
        <p className="text-[11px] text-muted-foreground -mt-4">
          A prévia abre numa janela separada. Nada é gravado até você apertar o play.
        </p>
      </div>

      <aside className="space-y-3">
        <Label className="text-xs uppercase tracking-wide text-muted-foreground">
          Como vai ficar
        </Label>
        <CompositionPreview settings={settings} cameraStream={cameraStream} />
        <LiveScript items={script} onChange={onScriptChange} />

        <div className="rounded-lg border border-border p-3 text-xs text-muted-foreground leading-relaxed">
          A gravação gera dois arquivos: o <strong className="text-foreground">completo</strong>,
          com tela e rosto o tempo todo, e o{" "}
          <strong className="text-foreground">editado</strong>, já com as trocas de layout
          aplicadas. Dos dois você cria um projeto novo direto no editor.
        </div>
      </aside>
    </div>
  );
}
