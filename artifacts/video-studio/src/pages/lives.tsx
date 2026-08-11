import { Link } from "wouter";
import { useListVideos, getListVideosQueryKey } from "@workspace/api-client-react";
import { Loader2, MonitorPlay, Play, Clock } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

import { FloatingSidebar } from "@/components/floating-sidebar";
import { InlineRename } from "@/components/inline-rename";
import { useRenameVideo } from "@/hooks/use-rename-video";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { ProfileDialog } from "@/components/editor/profile-dialog";

function formatClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Pasta das gravações da Live. São os mesmos vídeos do estúdio, separados pela
 * origem: aqui ficam os que nasceram de uma gravação, e em Interactions os que
 * foram enviados para receber cards.
 */
export default function Lives() {
  const rename = useRenameVideo();
  const { data: videos = [], isLoading } = useListVideos({
    query: { queryKey: getListVideosQueryKey() },
  });

  const lives = Array.isArray(videos) ? videos.filter((v) => v.source === "live") : [];

  return (
    <div className="min-h-screen bg-background text-foreground dotted-bg font-sans">
      <FloatingSidebar />

      <main className="pl-24 pr-8 py-12 max-w-7xl mx-auto">
        <header className="mb-12 flex flex-wrap justify-between items-end gap-4">
          <div>
            <h1 className="text-4xl font-light tracking-tight mb-2">Lives</h1>
            <p className="text-muted-foreground text-lg">
              Suas gravações de tela, por nome.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <ProfileDialog triggerClassName="w-9 h-9 rounded-full flex items-center justify-center transition-colors text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" />
            <ThemeToggle />
            <Link href="/live">
              <Button className="rounded-full px-5 gap-2">
                <MonitorPlay className="w-4 h-4" /> Gravar Live
              </Button>
            </Link>
          </div>
        </header>

        {isLoading ? (
          <div className="flex justify-center py-20 text-muted-foreground">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : lives.length === 0 ? (
          <div className="text-center py-20 border border-border rounded-3xl bg-muted/20 backdrop-blur">
            <MonitorPlay className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-xl font-light mb-2">Nenhuma gravação ainda</h3>
            <p className="text-muted-foreground mb-6">
              Grave sua tela e ela aparece aqui, com o nome que você escolher.
            </p>
            <Link href="/live">
              <Button className="rounded-full px-6 gap-2">
                <MonitorPlay className="w-4 h-4" /> Gravar Live
              </Button>
            </Link>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {lives.map((video) => (
              <Link
                key={video.id}
                href={`/editor/${video.id}`}
                className="group rounded-2xl border border-border overflow-hidden bg-card hover:border-primary/50 transition-colors"
              >
                <div className="aspect-video bg-muted relative overflow-hidden">
                  {video.thumbnailUrl ? (
                    <img
                      src={video.thumbnailUrl}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                      <MonitorPlay className="w-8 h-8" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <Play className="w-10 h-10 text-white" />
                  </div>
                </div>
                <div className="p-4">
                  <InlineRename
                    value={video.title}
                    onSave={(next) => void rename(video.id, next)}
                    className="font-medium truncate"
                  />
                  <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatClock(video.durationSec)}
                    </span>
                    <span>
                      {format(new Date(video.createdAt), "d 'de' MMM", { locale: ptBR })}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
