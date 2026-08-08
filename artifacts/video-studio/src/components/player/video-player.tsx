import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  useGetVideo,
  useListInteractions,
  useGetBranding,
  getGetVideoQueryKey,
  getListInteractionsQueryKey,
  getGetBrandingQueryKey,
} from "@workspace/api-client-react";
import { Loader2, Play, Pause, Volume2, VolumeX, Captions, CaptionsOff } from "lucide-react";
import { InteractionOverlay } from "@/components/player/interaction-overlay";
import { getInteractionMeta } from "@/components/editor/timeline-shared";

/**
 * Full-viewport interactive video player used by the public pages
 * (/watch/:id and /playlist/:id). Renders the video, interaction
 * overlays, captions, lead capture and player controls.
 */
export function VideoPlayer({
  videoId,
  autoStart = false,
  onEnded,
  overlay,
}: {
  videoId: number;
  /** Start playback immediately (used when advancing inside a playlist). */
  autoStart?: boolean;
  /** Called when the video finishes playing. */
  onEnded?: () => void;
  /** Extra UI rendered above the video (e.g. playlist navigation). */
  overlay?: ReactNode;
}) {
  const { data: video, isLoading: videoLoading, isError } = useGetVideo(videoId, {
    query: { enabled: !!videoId, queryKey: getGetVideoQueryKey(videoId) },
  });
  const { data: interactions = [], isLoading: interLoading } = useListInteractions(videoId, {
    query: { enabled: !!videoId, queryKey: getListInteractionsQueryKey(videoId) },
  });
  const { data: branding } = useGetBranding(videoId, {
    query: { enabled: !!videoId, queryKey: getGetBrandingQueryKey(videoId) },
  });

  const videoRef = useRef<HTMLVideoElement>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [started, setStarted] = useState(autoStart);
  const [captionsOn, setCaptionsOn] = useState(true);
  // Interactions the viewer already dismissed/completed in this session
  const [dismissed, setDismissed] = useState<Set<number>>(new Set());
  const pausedFor = useRef<Set<number>>(new Set());

  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1024);
  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  const isMobile = windowWidth < 640;
  const isTablet = windowWidth >= 640 && windowWidth < 1024;

  // Autoplay when advancing inside a playlist
  useEffect(() => {
    if (autoStart && video && videoRef.current) {
      videoRef.current.play().catch(() => {
        // Autoplay may be blocked; viewer can press play.
      });
    }
  }, [autoStart, video]);

  // Keep the caption track's mode in sync with the CC toggle
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    for (let i = 0; i < el.textTracks.length; i++) {
      el.textTracks[i].mode = captionsOn ? "showing" : "hidden";
    }
  }, [captionsOn, video?.captionsUrl, videoLoading]);

  // Auto-pause when an interaction with a pause action becomes active
  useEffect(() => {
    if (!isPlaying) return;
    for (const inter of interactions) {
      if (dismissed.has(inter.id)) continue;
      const action = inter.action || (inter.pauseOnShow ? 'pause' : 'blur');
      if ((action === 'pause' || action === 'pause_blur' || action === 'skip') && currentTime >= inter.timeSec && currentTime - inter.timeSec < 0.5) {
        if (!pausedFor.current.has(inter.id)) {
          pausedFor.current.add(inter.id);
          videoRef.current?.pause();
          break;
        }
      } else if (Math.abs(currentTime - inter.timeSec) > 1.5) {
        pausedFor.current.delete(inter.id);
      }
    }
  }, [currentTime, isPlaying, interactions, dismissed]);

  if (videoLoading || interLoading) {
    return (
      <div className="h-screen w-screen bg-black flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-white/50" />
      </div>
    );
  }

  if (isError || !video) {
    return (
      <div className="h-screen w-screen bg-black flex items-center justify-center text-white/60 text-sm">
        Vídeo não encontrado.
      </div>
    );
  }

  // Active interactions: we pass all of them to InteractionOverlay, and it handles the exit animation using isDismissed
  const activeInteractions = interactions.filter((i) => {
    const action = i.action || (i.pauseOnShow ? 'pause' : 'blur');
    const end = action === 'blur' ? i.timeSec + (i.blurDurationSec ?? 5) : (i.endTimeSec || i.timeSec + 15);
    // Add 1 second to end time to allow exit animation to play even if time just passed
    return currentTime >= i.timeSec && currentTime <= end + 1;
  });

  const isVideoBlurred = activeInteractions.some(i => {
    if (dismissed.has(i.id)) return false;
    const action = i.action || (i.pauseOnShow ? 'pause' : 'blur');
    return action === 'pause_blur' || action === 'blur';
  });

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play();
      setStarted(true);
    } else {
      el.pause();
    }
  };

  const dismiss = (id: number) => {
    setDismissed((prev) => new Set(prev).add(id));
    // Resume playback after completing/dismissing an interaction
    videoRef.current?.play();
  };

  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = videoRef.current;
    if (!el || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    el.currentTime = ratio * duration;
  };

  return (
    <div className="h-screen w-screen bg-black relative overflow-hidden select-none group/player">
      <video
        ref={videoRef}
        src={video.videoUrl}
        poster={video.thumbnailUrl || undefined}
        className={`w-full h-full object-contain transition-all duration-500 ${isVideoBlurred ? 'blur-md scale-105 opacity-50' : 'blur-0 scale-100 opacity-100'}`}
        playsInline
        muted={muted}
        onClick={togglePlay}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={onEnded}
        crossOrigin="anonymous"
      >
        {video.captionsUrl && (
          <track
            kind="captions"
            src={video.captionsUrl}
            srcLang="pt"
            label="Legendas"
            default
          />
        )}
      </video>

      {/* Interaction overlays */}
      {activeInteractions.map((inter) => {
        return (
          <div key={inter.id} className="absolute inset-0 pointer-events-none">
            <InteractionOverlay 
              interaction={inter} 
              branding={branding} 
              currentTime={currentTime}
              isDismissed={dismissed.has(inter.id)}
              onComplete={() => dismiss(inter.id)}
              onDismiss={() => dismiss(inter.id)}
              isMobile={isMobile}
              isTablet={isTablet}
            />
          </div>
        );
      })}

      {/* Big initial play button */}
      {!started && !isPlaying && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="Reproduzir"
          className="absolute inset-0 flex items-center justify-center bg-black/30"
        >
          <span
            className="w-20 h-20 rounded-full flex items-center justify-center shadow-2xl transition-transform hover:scale-110"
            style={{ backgroundColor: branding?.primaryColor || "#10b981" }}
          >
            <Play className="w-9 h-9 text-white ml-1" fill="currentColor" />
          </span>
        </button>
      )}

      {/* Extra overlay UI (e.g. playlist navigation) */}
      {overlay}

      {/* Controls bar */}
      <div
        className={`absolute bottom-0 left-0 right-0 px-4 pb-3 pt-10 bg-gradient-to-t from-black/80 to-transparent transition-opacity duration-300 pointer-events-auto ${
          !started ? "opacity-0" : isPlaying ? "opacity-0 group-hover/player:opacity-100" : "opacity-100"
        }`}
      >
        <div className="h-4 w-full cursor-pointer mb-2 flex items-center relative" onClick={seek}>
          <div className="h-1.5 w-full bg-white/20 rounded-full">
            <div
              className="h-full rounded-full"
              style={{
                width: duration ? `${(currentTime / duration) * 100}%` : "0%",
                backgroundColor: branding?.primaryColor || "#10b981",
              }}
            />
          </div>
          {/* Interaction markers */}
          {video.showInteractionMarkers && duration > 0 && interactions.map((inter) => {
            const meta = getInteractionMeta(inter.kind);
            const left = Math.min(100, Math.max(0, (inter.timeSec / duration) * 100));
            return (
              <div
                key={inter.id}
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 group/marker"
                style={{ left: `${left}%` }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (videoRef.current) videoRef.current.currentTime = inter.timeSec;
                }}
              >
                <span className={`block w-2.5 h-2.5 rounded-full ring-2 ring-black/60 ${meta.bg} transition-transform group-hover/marker:scale-150`} />
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/marker:block whitespace-nowrap rounded-md bg-black/90 px-2 py-1 text-[11px] text-white shadow-lg pointer-events-none">
                  <span className="font-medium">{meta.label}</span>
                  <span className="opacity-60"> · {formatTime(inter.timeSec)}</span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-4 text-white">
          <button type="button" onClick={togglePlay} aria-label={isPlaying ? "Pausar" : "Reproduzir"} className="p-2 -ml-2 rounded-full hover:bg-white/10 transition-colors">
            {isPlaying ? <Pause className="w-5 h-5" fill="currentColor" /> : <Play className="w-5 h-5" fill="currentColor" />}
          </button>
          <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? "Ativar som" : "Silenciar"} className="p-2 -ml-2 rounded-full hover:bg-white/10 transition-colors">
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>
          {video.captionsUrl && (
            <button
              type="button"
              onClick={() => setCaptionsOn((c) => !c)}
              aria-label={captionsOn ? "Desativar legendas" : "Ativar legendas"}
              className={`p-2 -ml-2 rounded-full hover:bg-white/10 transition-colors ${captionsOn ? "" : "opacity-50"}`}
            >
              {captionsOn ? <Captions className="w-5 h-5" /> : <CaptionsOff className="w-5 h-5" />}
            </button>
          )}
          <span className="text-xs font-medium tabular-nums opacity-80">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>
        </div>
      </div>
    </div>
  );
}

function formatTime(sec: number) {
  if (!Number.isFinite(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}
