import { useEffect, useState } from "react";
import { useUpdateVideo, getGetVideoQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RefreshCw, UploadCloud, Link as LinkIcon, Youtube, Film, HardDrive } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { uploadBlob } from "@/lib/upload";
import { extractVideoMetadata } from "@/lib/video-metadata";

type SourceMode = "upload" | "url";

export function ReplaceVideoDialog({ videoId, currentUrl }: { videoId: number, currentUrl: string }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<SourceMode>("upload");
  const [url, setUrl] = useState(currentUrl);
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Resync when switching projects via tabs or after a replacement, and on every open.
  // Do not reset busy/status here: the upload continues in background after the dialog closes.
  useEffect(() => {
    setUrl(currentUrl);
    setFile(null);
  }, [videoId, currentUrl, open]);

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

  const canSubmit = !busy && (mode === "upload" ? !!file : !!url);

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
