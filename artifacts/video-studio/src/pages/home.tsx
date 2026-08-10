import { useState } from "react";
import { Link, useLocation } from "wouter";
import { 
  useListVideos, 
  useCreateVideo, 
  useDeleteVideo, 
  useGetSummary,
  getListVideosQueryKey,
  getGetSummaryQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { FloatingSidebar } from "@/components/floating-sidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ShimmerInput } from "@/components/ui/shimmer-input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Video, MoreVertical, Trash2, Clock, Play, Plus, Activity, UploadCloud, MonitorPlay, Link as LinkIcon } from "lucide-react";
import { extractVideoMetadata } from "@/lib/video-metadata";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { uploadBlob } from "@/lib/upload";
import { useUploads } from "@/components/uploads-provider";
import { useConfirm } from "@/components/confirm-dialog";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

import { ThemeToggle } from "@/components/theme-toggle";
import { ProfileDialog } from "@/components/editor/profile-dialog";

// hint: Logic changed on both sides. Requires understanding intent of each change.
import { PlaylistsSection } from "@/components/playlists/playlists-section";
export default function Home() {
  return (
    <div className="min-h-screen bg-background text-foreground dotted-bg font-sans selection:bg-primary/30">
      <FloatingSidebar />
      
      <main className="pl-24 pr-8 py-12 max-w-7xl mx-auto">
        <header className="mb-12 flex justify-between items-end">
          <div>
            <h1 className="text-4xl font-light tracking-tight text-foreground mb-2">VIS <span className="text-muted-foreground text-2xl font-light">Video Interactive Studio</span></h1>
            <p className="text-muted-foreground text-lg">Seu espaço de trabalho interativo.</p>
          </div>
          <div className="flex items-center gap-4">
            <ProfileDialog triggerClassName="w-9 h-9 rounded-full flex items-center justify-center transition-colors text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" />
            <ThemeToggle />
            <Link href="/live">
              <Button variant="outline" className="rounded-full px-5 gap-2">
                <MonitorPlay className="w-4 h-4" /> Live
              </Button>
            </Link>
            <CreateVideoDialog />
          </div>
        </header>

        <WorkspaceSummary />
        
        <div className="mt-16">
          <h2 className="text-2xl font-light text-foreground mb-6">Projetos Recentes</h2>
          <VideosList />
        </div>

        <PlaylistsSection />
      </main>
    </div>
  );
}

function WorkspaceSummary() {
  const { data: summary, isLoading } = useGetSummary();

  if (isLoading) {
    return <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-pulse">
      {[1, 2, 3].map(i => <div key={i} className="h-32 bg-muted rounded-2xl" />)}
    </div>;
  }

  if (!summary) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      <Card className="bg-card/40 backdrop-blur border-border shadow-xl">
        <CardHeader className="pb-2">
          <CardDescription className="flex items-center gap-2 text-muted-foreground uppercase text-xs font-mono tracking-widest">
            <Video className="w-4 h-4" /> Vídeos Ativos
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-5xl font-light text-foreground">{summary.totalVideos}</div>
        </CardContent>
      </Card>
      
      <Card className="bg-card/40 backdrop-blur border-border shadow-xl">
        <CardHeader className="pb-2">
          <CardDescription className="flex items-center gap-2 text-muted-foreground uppercase text-xs font-mono tracking-widest">
            <Activity className="w-4 h-4" /> Interações Criadas
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-5xl font-light text-foreground">{summary.totalInteractions}</div>
        </CardContent>
      </Card>

      <Card className="bg-card/40 backdrop-blur border-border shadow-xl">
        <CardHeader className="pb-2">
          <CardDescription className="flex items-center gap-2 text-muted-foreground uppercase text-xs font-mono tracking-widest">
            <Clock className="w-4 h-4" /> Leads Capturados
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-5xl font-light text-primary">{summary.totalLeads}</div>
        </CardContent>
      </Card>
    </div>
  );
}

function VideosList() {
  const { data: videos, isLoading } = useListVideos();
  const deleteVideo = useDeleteVideo();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  if (isLoading) {
    return <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-pulse">
      {[1, 2, 3].map(i => <div key={i} className="aspect-video bg-muted rounded-2xl" />)}
    </div>;
  }

  if (!videos || videos.length === 0) {
    return (
      <div className="text-center py-20 border border-border rounded-3xl bg-muted/20 backdrop-blur">
        <Video className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
        <h3 className="text-xl text-foreground font-light mb-2">Nenhum projeto encontrado</h3>
        <p className="text-muted-foreground mb-6">Crie seu primeiro vídeo interativo para começar.</p>
        <CreateVideoDialog />
      </div>
    );
  }

  const handleDelete = async (id: number) => {
    const ok = await confirm({
      title: "Excluir este projeto?",
      description: "O vídeo e as interações dele são removidos. Não dá para desfazer.",
      confirmLabel: "Excluir",
      destructive: true,
      rememberKey: "delete-video",
    });
    if (!ok) return;
    try {
      await deleteVideo.mutateAsync({ id });
      toast({ description: "Projeto excluído com sucesso." });
      queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() });
      queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
    } catch (err) {
      toast({ variant: "destructive", description: "Erro ao excluir o vídeo." });
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {videos.map(video => (
        <Card key={video.id} className="group bg-card/60 backdrop-blur border-border shadow-xl hover:border-border/80 transition-all overflow-hidden flex flex-col">
          <div 
            className="aspect-video bg-muted relative flex items-center justify-center border-b border-border cursor-pointer"
            onClick={() => setLocation(`/editor/${video.id}`)}
          >
            {video.thumbnailUrl ? (
              <img src={video.thumbnailUrl} alt={video.title} className="w-full h-full object-cover opacity-60 group-hover:opacity-100 transition-opacity" />
            ) : (
              <Video className="w-10 h-10 text-muted-foreground/50" />
            )}
            <div className="absolute inset-0 bg-background/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              <div className="w-14 h-14 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-2xl">
                <Play className="w-6 h-6 ml-1" />
              </div>
            </div>
            <div className="absolute bottom-3 right-3 bg-background/80 backdrop-blur px-2 py-1 rounded text-xs font-mono text-foreground/80">
              {Math.floor(video.durationSec / 60)}:{(video.durationSec % 60).toString().padStart(2, '0')}
            </div>
          </div>
          <CardContent className="p-5 flex items-start justify-between flex-1">
            <div className="flex-1 min-w-0 pr-4 cursor-pointer" onClick={() => setLocation(`/editor/${video.id}`)}>
              <h3 className="text-lg text-foreground font-medium truncate">{video.title}</h3>
              <p className="text-sm text-muted-foreground mt-1 truncate">
                {format(new Date(video.createdAt), "d 'de' MMMM", { locale: ptBR })}
              </p>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full text-muted-foreground hover:text-foreground hover:bg-accent shrink-0">
                  <MoreVertical className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="bg-popover border-border text-foreground">
                <DropdownMenuItem className="cursor-pointer" onClick={() => setLocation(`/editor/${video.id}`)}>
                  <Play className="w-4 h-4 mr-2" /> Editar Interações
                </DropdownMenuItem>
                <DropdownMenuItem className="cursor-pointer text-destructive focus:text-destructive focus:bg-destructive/10" onClick={() => handleDelete(video.id)}>
                  <Trash2 className="w-4 h-4 mr-2" /> Excluir
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function CreateVideoDialog() {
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
        <Button className="rounded-full shadow-lg shadow-primary/20 px-6">
          <Plus className="w-4 h-4 mr-2" /> Criar Projeto
        </Button>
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
