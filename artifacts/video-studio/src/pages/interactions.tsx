import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  useListVideos,
  useListPlaylists,
  useGetPlaylist,
  getGetPlaylistQueryKey,
} from "@workspace/api-client-react";
import { Clock, ListVideo, Loader2, MonitorPlay, Plus, Video } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

import { FloatingSidebar } from "@/components/floating-sidebar";
import { InlineRename } from "@/components/inline-rename";
import { useRenameVideo } from "@/hooks/use-rename-video";
import { ThemeToggle } from "@/components/theme-toggle";
import { ProfileDialog } from "@/components/editor/profile-dialog";
import { CreateVideoDialog } from "@/components/create-video-dialog";

function formatClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Descobre em quais playlists um vídeo está. A lista de playlists não traz os
 * vídeos, então cada playlist é consultada por um componente próprio — é o que
 * permite usar o hook uma vez por playlist, sem laço de hooks.
 */
function PlaylistProbe({
  playlistId,
  name,
  onLoaded,
}: {
  playlistId: number;
  name: string;
  onLoaded: (name: string, videoIds: number[]) => void;
}) {
  const { data } = useGetPlaylist(playlistId, {
    query: {
      queryKey: getGetPlaylistQueryKey(playlistId),
      select: (playlist) => playlist,
    },
  });

  const key = data?.items?.map((item) => item.videoId).join(",") ?? "";

  // Reportar durante a renderização atualizaria o pai no meio do render dele.
  // O efeito roda depois, e a chave garante uma chamada por conjunto de ids.
  useEffect(() => {
    if (!key) return;
    onLoaded(name, key.split(",").map(Number));
  }, [key, name, onLoaded]);

  return null;
}

export default function Interactions() {
  const rename = useRenameVideo();
  const { data: videos = [], isLoading } = useListVideos();
  const { data: playlists = [] } = useListPlaylists();
  const [, setLocation] = useLocation();
  const [byVideo, setByVideo] = useState<Record<number, string[]>>({});

  const collect = useCallback((name: string, videoIds: number[]) => {
    setByVideo((prev) => {
      const next = { ...prev };
      for (const id of videoIds) {
        const current = next[id] ?? [];
        if (!current.includes(name)) next[id] = [...current, name];
      }
      return next;
    });
  }, []);

  const list = Array.isArray(videos) ? videos : [];

  return (
    <div className="min-h-screen bg-background text-foreground dotted-bg font-sans">
      <FloatingSidebar />

      {playlists.map((p) => (
        <PlaylistProbe key={p.id} playlistId={p.id} name={p.name} onLoaded={collect} />
      ))}

      <main className="pl-24 pr-8 py-12 max-w-7xl mx-auto">
        <header className="mb-12 flex flex-wrap justify-between items-end gap-4">
          <div>
            <h1 className="text-4xl font-light tracking-tight mb-2">Interactions</h1>
            <p className="text-muted-foreground text-lg">
              Vídeos com cards de interação. Clique num deles para abrir o canvas.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <ProfileDialog triggerClassName="w-9 h-9 rounded-full flex items-center justify-center transition-colors text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" />
            <ThemeToggle />
          </div>
        </header>

        {isLoading ? (
          <div className="flex justify-center py-20 text-muted-foreground">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Em branco: cria do zero ou por upload, e o canvas abre em seguida. */}
            <CreateVideoDialog
              trigger={
                <button
                  type="button"
                  className="group rounded-2xl border-2 border-dashed border-border hover:border-primary/60 bg-muted/10 transition-colors flex flex-col items-center justify-center gap-3 min-h-[260px] text-muted-foreground hover:text-foreground"
                >
                  <span className="w-14 h-14 rounded-full bg-primary/10 group-hover:bg-primary/20 flex items-center justify-center transition-colors">
                    <Plus className="w-6 h-6 text-primary" />
                  </span>
                  <span className="text-sm font-medium">Nova interação</span>
                  <span className="text-xs px-6 text-center leading-snug">
                    Comece em branco ou envie um vídeo. O canvas abre assim que estiver
                    pronto.
                  </span>
                </button>
              }
            />

            {list.map((video) => {
              const playlistNames = byVideo[video.id] ?? [];
              return (
                <div
                  key={video.id}
                  onClick={() => setLocation(`/editor/${video.id}`)}
                  className="group cursor-pointer rounded-2xl border border-border overflow-hidden bg-card/60 backdrop-blur hover:border-primary/50 transition-colors flex flex-col"
                >
                  <div className="aspect-video bg-muted flex items-center justify-center">
                    {video.thumbnailUrl ? (
                      <img
                        src={video.thumbnailUrl}
                        alt=""
                        className="w-full h-full object-cover opacity-70 group-hover:opacity-100 transition-opacity"
                      />
                    ) : (
                      <Video className="w-10 h-10 text-muted-foreground/50" />
                    )}
                  </div>

                  <div className="p-4 flex-1 flex flex-col gap-2">
                    <InlineRename
                      value={video.title}
                      onSave={(next) => void rename(video.id, next)}
                      className="font-medium truncate"
                    />

                    <div className="flex flex-wrap items-center gap-1.5">
                      {video.source === "live" && (
                        <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-primary/15 text-primary">
                          <MonitorPlay className="w-3 h-3" />
                          Gravado na Live
                        </span>
                      )}
                      {playlistNames.map((name) => (
                        <span
                          key={name}
                          className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground"
                          title="Está nesta playlist"
                        >
                          <ListVideo className="w-3 h-3" />
                          {name}
                        </span>
                      ))}
                      {video.source !== "live" && playlistNames.length === 0 && (
                        <span className="text-[11px] text-muted-foreground">
                          Sem vínculo com Live ou playlist
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-xs text-muted-foreground mt-auto pt-1">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatClock(video.durationSec)}
                      </span>
                      <span>
                        {format(new Date(video.createdAt), "d 'de' MMM", { locale: ptBR })}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!isLoading && list.length === 0 && (
          <p className="text-sm text-muted-foreground mt-6">
            Nenhuma interação ainda. Comece pelo card em branco, ou{" "}
            <Link href="/live" className="underline">
              grave uma Live
            </Link>
            .
          </p>
        )}
      </main>
    </div>
  );
}
