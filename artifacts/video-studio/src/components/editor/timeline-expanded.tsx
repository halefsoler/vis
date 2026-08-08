import React, { useEffect, useRef, useState, useMemo } from "react";
import { X, Play, Pause } from "lucide-react";
import { Video, Interaction } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { getInteractionMeta, formatTime, VolumeControl } from "./timeline-shared";
import { VideoOverlay } from "./video-overlay";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface TimelineExpandedProps {
  isOpen: boolean;
  onClose: () => void;
  video: Video;
  interactions: Interaction[];
  currentTime: number;
  duration: number;
  onTimeUpdate: (time: number) => void;
  /** Pauses the canonical editor video and seeks it (used for frame-by-frame stepping). */
  onPauseAndSeek: (time: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  volume: number;
  muted: boolean;
  onVolumeChange: (v: number) => void;
  onToggleMute: () => void;
  liveDrafts?: Record<number, Partial<Interaction>>;
}

// Simple memory cache for thumbnails
const thumbnailCache: Record<string, string[]> = {};

export function TimelineExpanded({
  isOpen, onClose, video, interactions, currentTime, duration, onTimeUpdate, onPauseAndSeek, isPlaying, onTogglePlay, selectedId, onSelect, volume, muted, onVolumeChange, onToggleMute, liveDrafts
}: TimelineExpandedProps) {
  const [thumbnails, setThumbnails] = useState<string[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const expandedVideoRef = useRef<HTMLVideoElement>(null);
  const videoBoxRef = useRef<HTMLDivElement>(null);
  const [blurActiveForIds, setBlurActiveForIds] = useState<Set<number>>(new Set());
  const isVideoBlurred = blurActiveForIds.size > 0;
  
  const BASE_THUMBNAIL_COUNT = 15;
  const THUMBNAIL_COUNT = Math.max(BASE_THUMBNAIL_COUNT, Math.floor(BASE_THUMBNAIL_COUNT * Math.min(zoomLevel, 8))); // Cap thumbnail gen to avoid freezing

  // Sync expanded video with playback state
  useEffect(() => {
    const v = expandedVideoRef.current;
    if (!v) return;

    if (isPlaying) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [isPlaying]);

  // Sync expanded video currentTime with props
  useEffect(() => {
    const v = expandedVideoRef.current;
    if (!v) return;

    // During playback, only sync on large drift to avoid stutter.
    // When paused (e.g. frame-by-frame stepping), sync precisely so the exact frame shows.
    const threshold = isPlaying ? 0.3 : 0.01;
    if (Math.abs(v.currentTime - currentTime) > threshold) {
      v.currentTime = currentTime;
    }
  }, [currentTime, isPlaying]);

  useEffect(() => {
    if (!isOpen || !video.videoUrl || duration <= 0) return;

    const cacheKey = `${video.videoUrl}_${THUMBNAIL_COUNT}`;
    if (thumbnailCache[cacheKey]) {
      setThumbnails(thumbnailCache[cacheKey]);
      return;
    }

    setIsGenerating(true);
    let isCancelled = false;
    const pendingTimeouts: ReturnType<typeof setTimeout>[] = [];
    const v = document.createElement("video");

    const generateThumbnails = async () => {
      v.crossOrigin = "anonymous";
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";

      const metadataOk = await new Promise<boolean>((resolve) => {
        v.onloadedmetadata = () => resolve(true);
        v.onerror = () => resolve(false);
        pendingTimeouts.push(setTimeout(() => resolve(false), 8000));
        v.src = video.videoUrl;
      });

      if (isCancelled) return;

      const placeholders = Array.from({ length: THUMBNAIL_COUNT }, () => "");

      if (!metadataOk) {
        // Video failed to load: show timestamp placeholders instead of hanging
        setThumbnails(placeholders);
        setIsGenerating(false);
        return;
      }

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        setThumbnails(placeholders);
        setIsGenerating(false);
        return;
      }

      // Use a fixed aspect ratio for thumbnails or video's aspect ratio
      const vw = v.videoWidth || 1280;
      const vh = v.videoHeight || 720;
      canvas.width = 160;
      canvas.height = (canvas.width * vh) / vw;

      const generated: string[] = [];
      const interval = duration / THUMBNAIL_COUNT;

      for (let i = 0; i < THUMBNAIL_COUNT; i++) {
        if (isCancelled) break;
        const time = i * interval + (interval / 2); // Sample middle of the block

        await new Promise<void>((resolve) => {
          // Attach the handler BEFORE seeking to avoid racing the 'seeked' event
          const to = setTimeout(() => resolve(), 1500);
          pendingTimeouts.push(to);
          v.onseeked = () => { clearTimeout(to); resolve(); };
          v.currentTime = time;
        });

        if (isCancelled) break;

        try {
          ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
          generated.push(canvas.toDataURL("image/jpeg", 0.5));
        } catch (e) {
          // CORS error or tainted canvas
          console.warn("Could not capture thumbnail due to CORS or error", e);
          generated.push(""); // Push empty to show placeholder
        }
      }

      if (!isCancelled) {
        // Bound the cache: evict oldest entries beyond 8
        const keys = Object.keys(thumbnailCache);
        if (keys.length >= 8) delete thumbnailCache[keys[0]];
        thumbnailCache[cacheKey] = generated;
        setThumbnails(generated);
        setIsGenerating(false);
      }
    };

    generateThumbnails();

    return () => {
      isCancelled = true;
      pendingTimeouts.forEach(clearTimeout);
      // Release the hidden video element
      v.onloadedmetadata = null;
      v.onerror = null;
      v.onseeked = null;
      v.removeAttribute("src");
      v.load();
    };
  }, [isOpen, video.videoUrl, duration, THUMBNAIL_COUNT]);

  // Handle escape key
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  // Frame-by-frame navigation with arrow keys (Shift = 1s jumps)
  const FRAME_STEP = 1 / 30; // assume 30fps when frame rate is unknown
  useEffect(() => {
    if (!isOpen) return;
    const handleArrows = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      // Don't hijack arrows while typing in inputs/textareas/contenteditable
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (!Number.isFinite(duration) || duration <= 0) return;
      e.preventDefault();
      const step = e.shiftKey ? 1 : FRAME_STEP;
      const delta = e.key === "ArrowLeft" ? -step : step;
      const next = Math.max(0, Math.min(duration, currentTime + delta));
      // Pause the canonical editor video and seek it so both views land on the exact frame
      onPauseAndSeek(next);
    };
    window.addEventListener("keydown", handleArrows);
    return () => window.removeEventListener("keydown", handleArrows);
  }, [isOpen, duration, currentTime, onPauseAndSeek]);

  const isScrubbing = useRef(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);

  const timeFromClientX = (clientX: number): number | null => {
    if (!containerRef.current || !Number.isFinite(duration) || duration <= 0) return null;
    const rect = containerRef.current.getBoundingClientRect();
    const percentage = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return percentage * duration;
  };

  const seekFromClientX = (clientX: number) => {
    if (!containerRef.current || !Number.isFinite(duration) || duration <= 0) return;
    const rect = containerRef.current.getBoundingClientRect();
    const percentage = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onTimeUpdate(percentage * duration);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Only start scrubbing if it's primary button, ignoring right clicks etc
    if (e.button !== 0) return;
    isScrubbing.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seekFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    setHoverTime(timeFromClientX(e.clientX));
    if (!isScrubbing.current) return;
    seekFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const wasScrubbing = isScrubbing.current;
    isScrubbing.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    // Clicar numa cena: busca o tempo e começa a tocar a partir dali
    if (wasScrubbing && !isPlaying) {
      onTogglePlay();
    }
  };

  const handlePointerLeave = () => {
    setHoverTime(null);
  };

  const handleZoomIn = () => setZoomLevel(prev => Math.min(prev * 1.5, 20));
  const handleZoomOut = () => setZoomLevel(prev => Math.max(prev / 1.5, 1));
  const handleZoomReset = () => setZoomLevel(1);

  // Wheel zoom logic
  useEffect(() => {
    const scrollEl = scrollRef.current;
    if (!scrollEl) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        
        // Calculate pointer relative to timeline container for zoom centering
        const container = containerRef.current;
        if (!container) return;
        
        const rect = container.getBoundingClientRect();
        // Mouse X relative to the timeline container width (0 to 1)
        const pointerRatioX = (e.clientX - rect.left) / rect.width;
        
        const delta = -e.deltaY;
        const zoomDelta = Math.exp(delta * 0.01);
        
        setZoomLevel(prev => {
          const newZoom = Math.max(1, Math.min(prev * zoomDelta, 20));
          
          // Try to adjust scroll position so the point under cursor stays fixed
          if (newZoom !== prev && scrollEl.scrollWidth > scrollEl.clientWidth) {
            // Need to wait for next frame after render to adjust scroll
            requestAnimationFrame(() => {
              if (!containerRef.current) return;
              const newRect = containerRef.current.getBoundingClientRect();
              const expectedMouseX = (pointerRatioX * newRect.width);
              const scrollDiff = expectedMouseX - (e.clientX - scrollEl.getBoundingClientRect().left);
              scrollEl.scrollLeft += scrollDiff;
            });
          }
          
          return newZoom;
        });
      }
    };

    scrollEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => scrollEl.removeEventListener('wheel', handleWheel);
    // isOpen na dependência: o componente retorna null quando fechado, então o
    // ref só existe depois de abrir — sem isso o listener nunca era anexado.
  }, [isOpen]);

  // Ensure scroll is centered around playhead when zoom changes significantly
  useEffect(() => {
    if (zoomLevel === 1 && scrollRef.current) {
      scrollRef.current.scrollLeft = 0;
    }
  }, [zoomLevel]);

  // Keep playhead in view during playback if zoomed in
  useEffect(() => {
    if (zoomLevel > 1 && scrollRef.current && containerRef.current && duration > 0) {
      const scrollEl = scrollRef.current;
      const containerW = containerRef.current.offsetWidth;
      const playheadX = (currentTime / duration) * containerW;
      
      const scrollLeft = scrollEl.scrollLeft;
      const scrollWidth = scrollEl.clientWidth;
      
      // If playhead goes out of view (right 10% or left 10%), scroll it back into view
      if (playheadX > scrollLeft + scrollWidth * 0.9) {
        scrollEl.scrollLeft = playheadX - scrollWidth * 0.5;
      } else if (playheadX < scrollLeft + scrollWidth * 0.1) {
        scrollEl.scrollLeft = playheadX - scrollWidth * 0.5;
      }
    }
  }, [currentTime, isPlaying, zoomLevel, duration]);

  const currentPct = duration > 0 ? (currentTime / duration) * 100 : 0;
  const zoomFactor = Math.max(1, zoomLevel);
  const containerWidthStyle = `${zoomFactor * 100}%`;

  // Régua com passos "redondos" de tempo, legíveis em qualquer zoom
  const rulerMarks = useMemo(() => {
    if (!Number.isFinite(duration) || duration <= 0) return { marks: [] as { time: number; label: boolean }[], step: 1 };
    // Aim for ~12 labeled marks across the visible width
    const targetLabels = 12 * zoomFactor;
    const rawStep = duration / targetLabels;
    const niceSteps = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
    const step = niceSteps.find(st => st >= rawStep) ?? 600;
    const marks: { time: number; label: boolean }[] = [];
    for (let t = 0; t <= duration + 1e-6; t += step / 2) {
      const isLabel = Math.round(t / (step / 2)) % 2 === 0;
      marks.push({ time: Math.min(t, duration), label: isLabel });
      if (marks.length > 2000) break;
    }
    return { marks, step };
  }, [duration, zoomFactor]);

  // Com passos abaixo de 1s, mostra décimos (ex: 00:02.5) para distinguir os rótulos
  const formatRulerTime = (t: number) =>
    rulerMarks.step < 1
      ? `${formatTime(t)}.${Math.floor((t % 1) * 10)}`
      : formatTime(t);

  // Importante: este early-return precisa vir DEPOIS de todos os hooks
  // (retornar antes muda a contagem de hooks entre renders e quebra o React)
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-xl flex flex-col animate-in fade-in duration-200">
      <div className="flex items-center justify-between p-6 border-b border-white/10 shrink-0">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-white">Timeline do Vídeo</h2>
          <p className="text-sm text-muted-foreground mt-1">Visão detalhada das interações e cenas</p>
        </div>
        
        <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full w-12 h-12 hover:bg-white/10">
          <X className="w-6 h-6 text-white" />
        </Button>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center p-8 max-w-7xl mx-auto w-full min-h-0">
        {/* Big Video Player */}
        <div className="flex-1 w-full min-h-0 bg-black rounded-xl border border-white/10 overflow-hidden mb-8 relative flex items-center justify-center group shadow-2xl">
          <div ref={videoBoxRef} className="relative h-full aspect-video max-w-full mx-auto">
            <video
              ref={expandedVideoRef}
              src={video.videoUrl}
              className={`w-full h-full object-contain cursor-pointer transition-all duration-500 ${isVideoBlurred ? 'blur-md scale-105 opacity-50' : ''}`}
              muted
              playsInline
              crossOrigin="anonymous"
              onClick={onTogglePlay}
            />
            {/* Interações sobre o vídeo (mesmo comportamento do preview lateral) */}
            {interactions.map(inter => (
              <VideoOverlay
                key={inter.id}
                interaction={{ ...inter, ...liveDrafts?.[inter.id], config: { ...inter.config, ...liveDrafts?.[inter.id]?.config } }}
                currentTime={currentTime}
                isPlaying={isPlaying}
                onPause={() => { if (isPlaying) onTogglePlay(); }}
                onPlay={() => { if (!isPlaying) onTogglePlay(); }}
                onStateChange={(id, _visible, blurActive) => {
                  setBlurActiveForIds(prev => {
                    if (blurActive === prev.has(id)) return prev;
                    const next = new Set(prev);
                    if (blurActive) next.add(id);
                    else next.delete(id);
                    return next;
                  });
                }}
                containerRef={videoBoxRef}
                isSelected={selectedId === inter.id}
                onSelect={() => onSelect(inter.id)}
              />
            ))}
          </div>
          {/* Play/Pause Overlay */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <Button 
              variant="outline" 
              size="icon" 
              className={`w-20 h-20 rounded-full border-white/20 bg-black/50 hover:bg-black/70 hover:border-white/40 pointer-events-auto transition-all duration-300 backdrop-blur-sm shadow-xl ${isPlaying ? 'opacity-0 group-hover:opacity-100 scale-95 hover:scale-100' : 'opacity-100 scale-100'}`}
              onClick={onTogglePlay}
            >
              {isPlaying ? <Pause className="w-10 h-10 text-white" /> : <Play className="w-10 h-10 text-white ml-1.5" />}
            </Button>
          </div>
          {/* Time Badge + Zoom */}
          <div className="absolute bottom-4 right-4 flex items-center gap-2">
            <div className="bg-black/60 px-3 py-1.5 rounded-md backdrop-blur border border-white/10 font-mono text-sm tracking-wider text-white shadow-lg pointer-events-none">
              {formatTime(currentTime)} <span className="text-white/50">/ {formatTime(duration)}</span>
            </div>
            <div className="flex items-center bg-black/60 border border-white/10 rounded-md backdrop-blur shadow-lg h-9 px-0.5">
              <button className="w-7 h-7 flex items-center justify-center rounded text-white/70 hover:text-white hover:bg-white/10 text-lg leading-none" onClick={handleZoomOut} title="Diminuir zoom da timeline">-</button>
              <button className="px-2 h-7 rounded text-xs font-mono text-white/90 hover:bg-white/10" onClick={handleZoomReset} title="Redefinir zoom">{Math.round(zoomLevel * 100)}%</button>
              <button className="w-7 h-7 flex items-center justify-center rounded text-white/70 hover:text-white hover:bg-white/10 text-base leading-none" onClick={handleZoomIn} title="Aumentar zoom da timeline">+</button>
            </div>
          </div>
          {/* Volume */}
          <div className="absolute bottom-4 left-4 bg-black/60 px-3 py-2 rounded-md backdrop-blur border border-white/10 shadow-lg">
            <VolumeControl volume={volume} muted={muted} onVolumeChange={onVolumeChange} onToggleMute={onToggleMute} />
          </div>
        </div>

        {/* Timeline Container with horizontal scroll */}
        <div 
          ref={scrollRef}
          className="w-full relative h-48 group select-none shrink-0 overflow-x-auto overflow-y-hidden scrollbar-thin scrollbar-thumb-white/20 scrollbar-track-transparent"
        >
          <div className="relative h-full" style={{ width: containerWidthStyle, minWidth: '100%' }}>
            {/* Rulers */}
            <div className="absolute top-0 left-0 right-0 h-6 border-b border-white/10">
              {rulerMarks.marks.map((m, i) => (
                <div
                  key={i}
                  className="absolute top-0 bottom-0"
                  style={{ left: `${(m.time / duration) * 100}%` }}
                >
                  <div className={`absolute bottom-0 w-px ${m.label ? 'h-3 bg-white/40' : 'h-1.5 bg-white/20'}`} />
                  {m.label && (
                    <span className="absolute top-0 -translate-x-1/2 text-[10px] text-white/60 font-mono whitespace-nowrap">
                      {formatRulerTime(m.time)}
                    </span>
                  )}
                </div>
              ))}
            </div>

            {/* Filmstrip */}
            <div 
              ref={containerRef}
              className="absolute top-12 left-0 right-0 h-24 bg-black/40 border border-white/10 rounded-lg overflow-hidden flex cursor-pointer"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onPointerLeave={handlePointerLeave}
              onContextMenu={e => e.preventDefault()}
            >
              {isGenerating || thumbnails.length === 0 ? (
                <div className="flex-1 flex items-center justify-center">
                  <div className="w-6 h-6 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                </div>
              ) : (
                thumbnails.map((src, i) => (
                  <div key={i} className="flex-1 h-full border-r border-white/5 last:border-none relative bg-white/5">
                    {src ? (
                      <img src={src} alt="" className="w-full h-full object-cover opacity-60 group-hover:opacity-100 transition-opacity" draggable={false} />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <span className="text-[10px] text-white/20 font-mono whitespace-nowrap overflow-hidden text-ellipsis px-1">
                          {formatTime(i * (duration / THUMBNAIL_COUNT))}
                        </span>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Hover playhead (segue o mouse) */}
            {hoverTime !== null && duration > 0 && (
              <div
                className="absolute top-6 bottom-0 pointer-events-none z-30"
                style={{ left: `${(hoverTime / duration) * 100}%` }}
              >
                <div className="absolute -top-5 -translate-x-1/2 bg-primary text-black text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded shadow-lg whitespace-nowrap">
                  {formatTime(hoverTime)}
                </div>
                <div className="absolute top-0 bottom-0 -translate-x-1/2 w-0.5 bg-primary/70" />
                <div className="absolute top-[calc(1.5rem+6rem)] -translate-x-1/2 w-3 h-3 rounded-full bg-primary shadow-lg" />
              </div>
            )}

            {/* Pins Track */}
            <div className="absolute top-4 left-0 right-0 h-8 pointer-events-none">
              {interactions.map(interaction => {
                const meta = getInteractionMeta(interaction.kind);
                const leftPct = (interaction.timeSec / duration) * 100;
                const hasDuration = typeof interaction.endTimeSec === 'number' && interaction.endTimeSec > interaction.timeSec;
                const widthPct = hasDuration ? ((interaction.endTimeSec! - interaction.timeSec) / duration) * 100 : 0;
                const isSelected = selectedId === interaction.id;
                
                const Icon = meta.icon;

                return (
                  <TooltipProvider key={interaction.id} delayDuration={0}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div 
                          className={`absolute top-0 h-full pointer-events-auto ${isSelected ? 'z-20' : 'z-10'}`}
                          style={{ left: `${leftPct}%`, width: hasDuration ? `${widthPct}%` : '0%' }}
                        >
                          {hasDuration && (
                            <div className={`absolute top-4 left-0 right-0 h-1.5 rounded-full opacity-40 ${meta.bg}`} />
                          )}
                          <div 
                            className={`absolute top-0 -translate-x-1/2 flex flex-col items-center cursor-pointer group`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelect(interaction.id);
                              onTimeUpdate(interaction.timeSec);
                            }}
                          >
                            <div className={`flex items-center justify-center w-7 h-7 rounded-full border-2 shadow-[0_4px_10px_rgba(0,0,0,0.5)] transition-all duration-200 ${isSelected ? 'scale-125 border-white ring-2 ring-white/20' : 'border-black/60 group-hover:scale-110 group-hover:border-white/50'} ${meta.bg} text-black`}>
                              <Icon className="w-3.5 h-3.5" />
                            </div>
                            {/* Stem connecting to the filmstrip */}
                            <div className={`w-0.5 h-3 mt-0.5 rounded-full ${isSelected ? 'bg-white' : meta.bg} opacity-70`} />
                          </div>
                        </div>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="flex flex-col gap-2 p-3 border-white/10 bg-black/90 text-white">
                        <div className="flex items-center gap-2">
                          <div className={`p-1.5 rounded-md ${meta.bgSubtle} ${meta.color}`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="font-semibold text-sm">{interaction.title}</div>
                            <div className="text-xs text-white/60 font-mono">{formatTime(interaction.timeSec)}{hasDuration && ` - ${formatTime(interaction.endTimeSec!)}`}</div>
                          </div>
                        </div>
                        <Button size="sm" variant="secondary" className="w-full text-xs h-7" onClick={() => {
                          onSelect(interaction.id);
                          onTimeUpdate(interaction.timeSec);
                          onClose();
                        }}>
                          Editar no canvas
                        </Button>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                );
              })}
            </div>

            {/* Playhead */}
            <div 
              className="absolute top-0 bottom-12 w-0.5 bg-primary z-20 shadow-[0_0_10px_hsl(var(--primary))] pointer-events-none"
              style={{ left: `${currentPct}%` }}
            >
              <div className="absolute -top-3 -translate-x-1/2 bg-primary text-primary-foreground text-[10px] font-mono font-bold px-1.5 py-0.5 rounded shadow-sm">
                {formatTime(currentTime)}
              </div>
              <div className="absolute bottom-0 -translate-x-1/2 w-3 h-3 rounded-full bg-primary" />
            </div>
          </div>
        </div>
      </div>

      {/* Legend Footer */}
      <div className="p-6 border-t border-white/10 shrink-0 flex items-center justify-center gap-6 flex-wrap bg-black/20">
        <div className="text-sm text-white/40 mr-2 uppercase tracking-wider font-semibold">Tipos:</div>
        {['lead_form', 'quiz', 'image', 'video', 'button', 'hotspot', 'transition'].map(kind => {
          const meta = getInteractionMeta(kind);
          const Icon = meta.icon;
          return (
            <div key={kind} className="flex items-center gap-2 text-sm text-white/80">
              <div className={`p-1.5 rounded-md ${meta.bgSubtle} ${meta.color}`}>
                <Icon className="w-4 h-4" />
              </div>
              {meta.label}
            </div>
          );
        })}
      </div>
    </div>
  );
}
