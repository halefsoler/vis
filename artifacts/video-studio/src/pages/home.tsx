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
import { InlineRename } from "@/components/inline-rename";
import { useRenameVideo } from "@/hooks/use-rename-video";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ShimmerInput } from "@/components/ui/shimmer-input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Video, MoreVertical, Trash2, Clock, Play, Plus, Activity, UploadCloud, MonitorPlay, MousePointerClick, Link as LinkIcon } from "lucide-react";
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
import { PlaylistsSection } from "@/components/playlists/playlists-section";
import { CreateVideoDialog } from "@/components/create-video-dialog";

// hint: Logic changed on both sides. Requires understanding intent of each change.
export default function Home() {
  return (
    <div className="min-h-screen bg-background text-foreground dotted-bg font-sans selection:bg-primary/30">
      <FloatingSidebar />
      
      <main className="pl-24 pr-8 py-12 max-w-7xl mx-auto">
        <header className="mb-12 flex justify-between items-end">
          <div>
            {/* A marca é o mesmo símbolo do menu Interactions e do ponteiro do
                estúdio. Interagir é o que o produto faz, e o cursor é o
                instrumento disso: um símbolo só liga as três coisas. */}
            {/* O nome sai da tela mas continua no documento: leitores de tela
                e o índice da página precisam de um título, e a imagem sozinha
                não diz nada para quem não a vê. */}
            <h1 className="mb-3">
              <span className="sr-only">VIS — Video Interactive Studio</span>
              <span
                aria-hidden="true"
                className="w-14 h-14 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center"
              >
                <MousePointerClick className="w-8 h-8" strokeWidth={2.2} />
              </span>
            </h1>
            <p className="text-muted-foreground text-lg">Seu espaço de trabalho interativo.</p>
          </div>
          <div className="flex items-center gap-4">
            <ProfileDialog triggerClassName="w-9 h-9 rounded-full flex items-center justify-center transition-colors text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" />
            <ThemeToggle />
          </div>
        </header>

        <WorkspaceSummary />

        <Section title="Interações Recentes" href="/" >
          <VideosList />
        </Section>

        <RecentLives />

        <PlaylistsSection />

      </main>
    </div>
  );
}

/** Bloco de seção da home, com título e link para a página cheia. */
function Section({
  title,
  href,
  children,
}: {
  title: string;
  href: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-16">
      <div className="flex items-end justify-between mb-6">
        <h2 className="text-2xl font-light text-foreground">{title}</h2>
        <Link href={href} className="text-sm text-muted-foreground hover:text-foreground">
          Ver tudo
        </Link>
      </div>
      {children}
    </section>
  );
}

/** Só aparece quando existe gravação: seção vazia na home é ruído. */
function RecentLives() {
  const rename = useRenameVideo();
  const { data: all } = useListVideos();
  const lives = Array.isArray(all) ? all.filter((v) => v.source === "live") : [];
  if (lives.length === 0) return null;

  return (
    <Section title="Lives Recentes" href="/lives">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {lives.slice(0, 3).map((video) => (
          <Link
            key={video.id}
            href={`/editor/${video.id}`}
            className="group rounded-2xl border border-border overflow-hidden bg-card/60 backdrop-blur hover:border-primary/50 transition-colors"
          >
            <div className="aspect-video bg-muted flex items-center justify-center">
              {video.thumbnailUrl ? (
                <img src={video.thumbnailUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <MonitorPlay className="w-10 h-10 text-muted-foreground/50" />
              )}
            </div>
            <div className="p-4">
              <InlineRename
                value={video.title}
                onSave={(next) => void rename(video.id, next)}
                className="font-medium truncate"
              />
              <p className="text-xs text-muted-foreground mt-1">
                {format(new Date(video.createdAt), "d 'de' MMM", { locale: ptBR })}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </Section>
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
  const rename = useRenameVideo();
  const { data: all, isLoading } = useListVideos();
  // Gravações da Live moram em /lives; aqui ficam só os vídeos de interação.
  const videos = Array.isArray(all) ? all.filter((v) => v.source !== "live") : all;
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
              <InlineRename
                value={video.title}
                onSave={(next) => void rename(video.id, next)}
                className="text-lg text-foreground font-medium truncate"
              />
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
