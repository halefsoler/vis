import { useState } from "react";
import { useParams } from "wouter";
import { useGetPlaylist, getGetPlaylistQueryKey } from "@workspace/api-client-react";
import { Loader2, SkipBack, SkipForward, ListVideo } from "lucide-react";
import { VideoPlayer } from "@/components/player/video-player";

/**
 * Public playlist page (/playlist/:id).
 * Plays the playlist's interactive videos in sequence: when a video
 * ends, the next one starts automatically.
 */
export default function PlaylistPage() {
  const params = useParams<{ id: string }>();
  const playlistId = parseInt(params.id || "0", 10);
  const [index, setIndex] = useState(0);
  const [advanced, setAdvanced] = useState(false);

  const { data: playlist, isLoading, isError } = useGetPlaylist(playlistId, {
    query: { enabled: !!playlistId, queryKey: getGetPlaylistQueryKey(playlistId) },
  });

  if (isLoading) {
    return (
      <div className="h-screen w-screen bg-black flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-white/50" />
      </div>
    );
  }

  if (isError || !playlist) {
    return (
      <div className="h-screen w-screen bg-black flex items-center justify-center text-white/60 text-sm">
        Playlist não encontrada.
      </div>
    );
  }

  const items = playlist.items;
  if (items.length === 0) {
    return (
      <div className="h-screen w-screen bg-black flex flex-col items-center justify-center gap-3 text-white/60 text-sm">
        <ListVideo className="w-8 h-8" />
        Esta playlist ainda não tem vídeos.
      </div>
    );
  }

  const safeIndex = Math.min(index, items.length - 1);
  const current = items[safeIndex]!;

  const goTo = (i: number) => {
    if (i < 0 || i >= items.length) return;
    setIndex(i);
    setAdvanced(true);
  };

  const overlay = (
    <div className="absolute top-0 left-0 right-0 px-4 pt-3 pb-8 bg-gradient-to-b from-black/70 to-transparent flex items-center gap-3 text-white pointer-events-auto opacity-100 transition-opacity duration-300">
      <ListVideo className="w-4 h-4 shrink-0 opacity-70" />
      <div className="min-w-0 flex-1">
        <p className="text-xs uppercase tracking-widest opacity-60 truncate">{playlist.name}</p>
        <p className="text-sm font-medium truncate">
          {safeIndex + 1}/{items.length} · {current.title}
        </p>
      </div>
      <button
        type="button"
        onClick={() => goTo(safeIndex - 1)}
        disabled={safeIndex === 0}
        aria-label="Vídeo anterior"
        className="p-2 rounded-full hover:bg-white/10 transition-colors disabled:opacity-30 disabled:pointer-events-none"
      >
        <SkipBack className="w-5 h-5" fill="currentColor" />
      </button>
      <button
        type="button"
        onClick={() => goTo(safeIndex + 1)}
        disabled={safeIndex === items.length - 1}
        aria-label="Próximo vídeo"
        className="p-2 rounded-full hover:bg-white/10 transition-colors disabled:opacity-30 disabled:pointer-events-none"
      >
        <SkipForward className="w-5 h-5" fill="currentColor" />
      </button>
    </div>
  );

  return (
    <VideoPlayer
      key={current.videoId}
      videoId={current.videoId}
      autoStart={advanced}
      onEnded={() => {
        if (safeIndex < items.length - 1) goTo(safeIndex + 1);
      }}
      overlay={overlay}
    />
  );
}
