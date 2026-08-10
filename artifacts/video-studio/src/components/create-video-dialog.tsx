import { useState } from "react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  useCreateVideo,
  getListVideosQueryKey,
  getGetSummaryQueryKey,
} from "@workspace/api-client-react";
import { Plus, UploadCloud, Link as LinkIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ShimmerInput } from "@/components/ui/shimmer-input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { uploadBlob } from "@/lib/upload";
import { useUploads } from "@/components/uploads-provider";
import { extractVideoMetadata } from "@/lib/video-metadata";

interface CreateVideoDialogProps {
  /** Gatilho customizado; sem ele, usa o botão redondo padrão. */
  trigger?: React.ReactNode;
}

/**
 * Criação de projeto: por upload (vai para a fila em segundo plano) ou por URL.
 * Ao terminar, o editor abre com o canvas pronto.
 */
export function CreateVideoDialog({ trigger }: CreateVideoDialogProps = {}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"upload" | "url">("upload");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("Novo Projeto Interativo");
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const createVideo = useCreateVideo();
  const { startJob } = useUploads();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const resetState = () => {
    setFile(null);
    setStatus(null);
    setBusy(false);
    setUrl("");
  };

  const createProject = async (videoUrl: string, durationSec: number, thumbnailUrl?: string) => {
    const vid = await createVideo.mutateAsync({
      data: { title, videoUrl, durationSec, ...(thumbnailUrl ? { thumbnailUrl } : {}) },
    });
    toast({ description: "Projeto criado." });
    setOpen(false);
    resetState();
    queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
    setLocation(`/editor/${vid.id}`);
  };

  const handleCreate = async () => {
    if (!title) return;
    setBusy(true);
    try {
      if (mode === "upload") {
        if (!file) return;
        // Vídeo é grande: o envio vai para a fila em segundo plano e o diálogo
        // fecha na hora, liberando a plataforma para o usuário.
        const projectTitle = title;
        const selected = file;
        startJob(projectTitle, async ({ setStep, setProgress, signal }) => {
          setStep("Lendo duração e gerando miniatura...");
          const objectUrl = URL.createObjectURL(selected);
          let meta;
          try {
            meta = await extractVideoMetadata(objectUrl);
          } finally {
            URL.revokeObjectURL(objectUrl);
          }

          setStep("Enviando vídeo...");
          setProgress(0);
          const videoUrl = await uploadBlob(
            selected,
            selected.name,
            selected.type || "video/mp4",
            { signal, onProgress: setProgress },
          );

          let thumbnailUrl: string | undefined;
          if (meta.thumbnailBlob) {
            setStep("Enviando miniatura...");
            setProgress(undefined);
            thumbnailUrl = await uploadBlob(
              meta.thumbnailBlob,
              "thumbnail.jpg",
              "image/jpeg",
              { signal },
            );
          }

          setStep("Criando projeto...");
          const vid = await createVideo.mutateAsync({
            data: {
              title: projectTitle,
              videoUrl,
              durationSec: Math.round(meta.durationSec),
              ...(thumbnailUrl ? { thumbnailUrl } : {}),
            },
          });
          queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
          toast({ description: `Projeto "${projectTitle}" pronto.` });
          return `/editor/${vid.id}`;
        });
        setOpen(false);
        resetState();
      } else {
        if (!url) return;
        setStatus("Lendo metadados do vídeo...");
        let durationSec = 0;
        let thumbnailUrl: string | undefined;
        try {
          const meta = await extractVideoMetadata(url);
          durationSec = Math.round(meta.durationSec);
          if (meta.thumbnailBlob) {
            thumbnailUrl = await uploadBlob(meta.thumbnailBlob, "thumbnail.jpg", "image/jpeg");
          }
        } catch {
          // URL may not allow metadata reads (CORS); create anyway.
        }
        setStatus("Criando projeto...");
        await createProject(url, durationSec, thumbnailUrl);
      }
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "Erro ao criar projeto.",
      });
    } finally {
      setBusy(false);
      setStatus(null);
    }
  };

  const canSubmit = !!title && (mode === "upload" ? !!file : !!url) && !busy;

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) resetState(); }}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button className="rounded-full shadow-lg shadow-primary/20 px-6">
            <Plus className="w-4 h-4 mr-2" /> Criar Projeto
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="bg-card border-border text-foreground sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle className="text-xl font-light">Novo Projeto de Vídeo</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="space-y-2">
            <label className="text-sm text-muted-foreground">Título do Projeto</label>
            <ShimmerInput 
              value={title} 
              placeholder="Ex: Novo Projeto Interativo"
              onChange={e => setTitle(e.target.value)} 
              className="bg-muted border-border focus-visible:border-primary text-foreground"
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant={mode === "upload" ? "default" : "ghost"}
              size="sm"
              className={mode === "upload" ? "" : "text-muted-foreground hover:bg-accent"}
              onClick={() => setMode("upload")}
            >
              <UploadCloud className="w-4 h-4 mr-2" /> Enviar arquivo
            </Button>
            <Button
              type="button"
              variant={mode === "url" ? "default" : "ghost"}
              size="sm"
              className={mode === "url" ? "" : "text-muted-foreground hover:bg-accent"}
              onClick={() => setMode("url")}
            >
              <LinkIcon className="w-4 h-4 mr-2" /> Usar URL
            </Button>
          </div>
          {mode === "upload" ? (
            <div className="space-y-2">
              <label className="text-sm text-muted-foreground">Arquivo de Vídeo</label>
              <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-border rounded-xl px-4 py-6 cursor-pointer hover:border-primary/50 hover:bg-accent/50 transition-colors">
                <UploadCloud className="w-6 h-6 text-muted-foreground/50" />
                <span className="text-sm text-muted-foreground text-center break-all">
                  {file ? file.name : "Clique para escolher um vídeo (MP4, WebM...)"}
                </span>
                {file && (
                  <span className="text-xs text-muted-foreground">
                    {(file.size / (1024 * 1024)).toFixed(1)} MB
                  </span>
                )}
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={e => setFile(e.target.files?.[0] ?? null)}
                  disabled={busy}
                />
              </label>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="text-sm text-muted-foreground">URL do Vídeo (MP4)</label>
              <ShimmerInput 
                value={url} 
                onChange={e => setUrl(e.target.value)} 
                placeholder="https://exemplo.com/video.mp4"
                className="bg-muted border-border focus-visible:border-primary text-foreground"
              />
            </div>
          )}
          {status && (
            <p className="text-sm text-primary animate-pulse">{status}</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy} className="hover:bg-accent">Cancelar</Button>
          <Button onClick={handleCreate} disabled={!canSubmit} className="bg-primary text-primary-foreground">
            {busy ? "Processando..." : "Criar Projeto"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
