import { useEffect, useState } from "react";
import { useUpdateVideo, getGetVideoQueryKey, useListVideos } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RefreshCw, UploadCloud, Link as LinkIcon, Youtube, Film, HardDrive, MonitorPlay, Search, Check } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { uploadBlob } from "@/lib/upload";
import { extractVideoMetadata } from "@/lib/video-metadata";

type SourceMode = "upload" | "url" | "live";

function formatDuration(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function ReplaceVideoDialog({ videoId, currentUrl }: { videoId: number, currentUrl: string }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<SourceMode>("upload");
  const [url, setUrl] = useState(currentUrl);
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [liveQuery, setLiveQuery] = useState("");
  const [pickedLiveId, setPickedLiveId] = useState<number | null>(null);

  // Resync when switching projects via tabs or after a replacement, and on every open.
  // Do not reset busy/status here: the upload continues in background after the dialog closes.
  useEffect(() => {
    setUrl(currentUrl);
    setFile(null);
    setPickedLiveId(null);
    setLiveQuery("");
  }, [videoId, currentUrl, open]);

  // As gravações são os vídeos marcados como "live". O próprio projeto sai da
  // lista: substituir um vídeo por ele mesmo não faz nada.
  const { data: allVideos = [] } = useListVideos();
  const lives = allVideos.filter(v => v.source === "live" && v.id !== videoId);
  const term = liveQuery.trim().toLowerCase();
  const liveResults = term
    ? lives.filter(v => v.title.toLowerCase().includes(term))
    : lives;
  const pickedLive = lives.find(v => v.id === pickedLiveId) ?? null;

  const updateVideo = useUpdateVideo();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // targetId is captured at submission time so a background upload always
  // updates the video that initiated it, even if the user switches tabs.
  const applyUrl = async (videoUrl: string, durationSec?: number, thumbnailUrl?: string, targetId: number = videoId) => {
    await updateVideo.mutateAsync({
      id: targetId,
      data: {
        videoUrl,
        ...(durationSec ? { durationSec } : {}),
        ...(thumbnailUrl ? { thumbnailUrl } : {}),
      }
    });
    toast({ description: "Vídeo substituído com sucesso." });
    queryClient.invalidateQueries({ queryKey: getGetVideoQueryKey(targetId) });
    setOpen(false);
  };

  // Runs the whole upload flow in background; the dialog is already closed.
  const runBackgroundUpload = async (f: File, targetId: number) => {
    setBusy(true);
    try {
      setStatus("Lendo duração e gerando miniatura...");
      const objectUrl = URL.createObjectURL(f);
      let meta;
      try {
        meta = await extractVideoMetadata(objectUrl);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
      setStatus("Enviando vídeo...");
      const videoUrl = await uploadBlob(f, f.name, f.type || "video/mp4");
      let thumbnailUrl: string | undefined;
      if (meta.thumbnailBlob) {
        setStatus("Enviando miniatura...");
        thumbnailUrl = await uploadBlob(meta.thumbnailBlob, "thumbnail.jpg", "image/jpeg");
      }
      setStatus("Salvando...");
      await applyUrl(videoUrl, Math.round(meta.durationSec), thumbnailUrl, targetId);
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "Erro ao substituir o vídeo.",
      });
    } finally {
      setBusy(false);
      setStatus(null);
    }
  };

  const handleSave = async () => {
    if (mode === "upload") {
      if (!file) return;
      const f = file;
      // Close the dialog immediately; the upload keeps running in background.
      setOpen(false);
      toast({ description: "Enviando vídeo em segundo plano. Você pode continuar editando." });
      void runBackgroundUpload(f, videoId);
    } else if (mode === "live") {
      if (!pickedLive) return;
      setBusy(true);
      try {
        // A gravação já está no bucket: reaproveitamos o arquivo, a duração e a
        // miniatura dela, sem reenviar nada.
        await applyUrl(
          pickedLive.videoUrl,
          Math.round(pickedLive.durationSec),
          pickedLive.thumbnailUrl ?? undefined,
        );
      } catch (err) {
        toast({
          variant: "destructive",
          description: err instanceof Error ? err.message : "Erro ao usar esta gravação.",
        });
      } finally {
        setBusy(false);
      }
    } else {
      if (!url) return;
      setBusy(true);
      try {
        await applyUrl(url);
      } catch (err) {
        toast({
          variant: "destructive",
          description: err instanceof Error ? err.message : "Erro ao substituir o vídeo.",
        });
      } finally {
        setBusy(false);
      }
    }
  };

  const canSubmit =
    !busy &&
    (mode === "upload" ? !!file : mode === "live" ? !!pickedLive : !!url);

  const SourceButton = ({ active, disabled, icon: Icon, label, hint, onClick }: {
    active?: boolean; disabled?: boolean; icon: any; label: string; hint?: string; onClick?: () => void;
  }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-colors ${
        disabled
          ? 'border-border text-muted-foreground/30 cursor-not-allowed'
          : active
            ? 'border-primary/60 bg-primary/10 text-foreground'
            : 'border-border text-muted-foreground hover:bg-accent'
      }`}
    >
      <Icon className="w-4 h-4" />
      <span>{label}</span>
      {hint && <span className="text-[10px] uppercase tracking-wide text-muted-foreground/50">{hint}</span>}
    </button>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          title={busy && status ? status : "Substituir vídeo"}
          className="relative w-10 h-10 rounded-full flex items-center justify-center transition-colors text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <RefreshCw className={`w-5 h-5 ${busy ? 'animate-spin text-primary' : ''}`} strokeWidth={1.5} />
          {busy && <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-primary animate-pulse" />}
        </button>
      </DialogTrigger>
      <DialogContent className="bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle className="text-xl font-light">Substituir Vídeo</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            As interações criadas no canvas serão mantidas nas suas posições e tempos atuais.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="flex flex-wrap gap-2">
            <SourceButton active={mode === "upload"} icon={UploadCloud} label="Upload de vídeo" onClick={() => setMode("upload")} />
            <SourceButton active={mode === "live"} icon={MonitorPlay} label="Das Lives" onClick={() => setMode("live")} />
            <SourceButton active={mode === "url"} icon={LinkIcon} label="URL (MP4)" onClick={() => setMode("url")} />
            <SourceButton disabled icon={Youtube} label="YouTube" hint="em breve" />
            <SourceButton disabled icon={Film} label="Vimeo" hint="em breve" />
            <SourceButton disabled icon={HardDrive} label="Google Drive" hint="em breve" />
          </div>

          {mode === "upload" ? (
            <div className="space-y-2">
              <label className="text-sm text-muted-foreground">Arquivo de vídeo</label>
              <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-border rounded-xl py-8 cursor-pointer hover:border-primary/50 hover:bg-accent/50 transition-colors">
                <UploadCloud className="w-6 h-6 text-muted-foreground/50" />
                <span className="text-sm text-muted-foreground">
                  {file ? file.name : "Clique para escolher um vídeo (MP4, WebM...)"}
                </span>
                {file && <span className="text-xs text-muted-foreground/50">{(file.size / (1024 * 1024)).toFixed(1)} MB</span>}
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={e => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
          ) : mode === "live" ? (
            <div className="space-y-2">
              <label className="text-sm text-muted-foreground">Escolher uma gravação</label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/60" />
                <Input
                  value={liveQuery}
                  onChange={e => setLiveQuery(e.target.value)}
                  placeholder="Buscar pelo nome da Live"
                  className="pl-9 bg-muted border-border focus-visible:border-primary text-foreground"
                />
              </div>

              {lives.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  Nenhuma gravação salva ainda. As Lives que você finalizar aparecem aqui.
                </p>
              ) : liveResults.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  Nenhuma gravação com esse nome.
                </p>
              ) : (
                <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                  {liveResults.map(live => {
                    const picked = live.id === pickedLiveId;
                    return (
                      <button
                        key={live.id}
                        type="button"
                        onClick={() => setPickedLiveId(picked ? null : live.id)}
                        className={`w-full flex items-center gap-3 p-2 rounded-lg border text-left transition-colors ${
                          picked
                            ? "border-primary/60 bg-primary/10"
                            : "border-border hover:bg-accent"
                        }`}
                      >
                        {/* A miniatura salva é o que diferencia duas gravações
                            de nomes parecidos, então ela vem antes do texto. */}
                        {live.thumbnailUrl ? (
                          <img
                            src={live.thumbnailUrl}
                            alt=""
                            className="w-24 h-14 rounded object-cover bg-muted shrink-0"
                          />
                        ) : (
                          <span className="w-24 h-14 rounded bg-muted flex items-center justify-center shrink-0">
                            <MonitorPlay className="w-5 h-5 text-muted-foreground/50" />
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm truncate">{live.title}</span>
                          <span className="block text-xs text-muted-foreground">
                            {formatDuration(live.durationSec)}
                          </span>
                        </span>
                        {picked && <Check className="w-4 h-4 text-primary shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <label className="text-sm text-muted-foreground">Nova URL do Vídeo (MP4)</label>
              <Input
                value={url}
                onChange={e => setUrl(e.target.value)}
                className="bg-muted border-border focus-visible:border-primary text-foreground"
              />
            </div>
          )}

          {busy && (
            <p className="text-sm text-primary animate-pulse">
              {status ?? "Enviando..."} — o envio continua em segundo plano.
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} className="text-muted-foreground hover:text-foreground">Fechar</Button>
          <Button onClick={handleSave} disabled={!canSubmit}>
            {busy ? "Enviando..." : "Salvar Substituição"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
