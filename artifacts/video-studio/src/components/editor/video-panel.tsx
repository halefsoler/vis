import { useEffect, useMemo, useRef, useState } from "react";
import { Video, Interaction, InteractionConfig, useCreateInteraction, useDeleteInteraction, useUpdateInteraction } from "@workspace/api-client-react";
import { Play, Pause, Plus, MousePointer2, Image as ImageIcon, Video as VideoIcon, Link as LinkIcon, Crosshair, Zap, Type, Trash2, Maximize2, AtSign, Phone, ClipboardList, Eye, X, Grid3x3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent } from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useQueryClient } from "@tanstack/react-query";
import { getListInteractionsQueryKey } from "@workspace/api-client-react";
import { format } from "date-fns";
import { getInteractionMeta, formatTime, VolumeControl } from "./timeline-shared";
import { TimelineExpanded } from "./timeline-expanded";
import { VideoPlayer } from "@/components/player/video-player";
import { AddInteractionMenu } from "./add-interaction-menu";
import { VideoOverlay } from "./video-overlay";
import { useConfirm } from "@/components/confirm-dialog";

interface VideoPanelProps {
  video: Video;
  interactions: Interaction[];
  videoRef: React.RefObject<HTMLVideoElement | null>;
  currentTime: number;
  onTimeUpdate: (time: number) => void;
  isPlaying: boolean;
  onPlayingChange: (playing: boolean) => void;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  liveDrafts?: Record<number, Partial<Interaction>>;
  onLiveChange?: (id: number, draft: Partial<Interaction> | null) => void;
}

export function VideoPanel({
  video, interactions, videoRef, currentTime, onTimeUpdate, isPlaying, onPlayingChange, selectedId, onSelect, liveDrafts, onLiveChange
}: VideoPanelProps) {
  const [duration, setDuration] = useState(video.durationSec || 0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);

  // Apply volume/mute to the video element
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = volume;
    v.muted = muted;
  }, [volume, muted, videoRef]);

  const togglePlay = () => {
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
      } else {
        videoRef.current.play();
      }
      onPlayingChange(!isPlaying);
    }
  };

  const onTimeUpdateRef = useRef(onTimeUpdate);
  const onPlayingChangeRef = useRef(onPlayingChange);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isFinalPreviewOpen, setIsFinalPreviewOpen] = useState(false);
  const [showThirdsGrid, setShowThirdsGrid] = useState(false);

  // Token que dispara a prévia da animação: muda ao selecionar outra interação
  // e ao trocar o efeito de entrada ou de saída dela.
  const selectedInteraction = interactions.find(i => i.id === selectedId);
  const selectedDraft = selectedId != null ? liveDrafts?.[selectedId] : undefined;
  const selectedAnimIn =
    selectedDraft?.config?.animationIn ?? selectedInteraction?.config?.animationIn ?? 'pop';
  const selectedAnimOut =
    selectedDraft?.config?.animationOut ?? selectedInteraction?.config?.animationOut ?? 'fade';
  const replayToken = `${selectedId}:${selectedAnimIn}:${selectedAnimOut}`;

  // Para cada interação, quando a próxima começa (limita a duração padrão).
  const nextTimeByInteractionId = useMemo(() => {
    const ordered = [...interactions].sort((a, b) => a.timeSec - b.timeSec);
    const map: Record<number, number | null> = {};
    ordered.forEach((inter, i) => {
      const next = ordered.slice(i + 1).find(n => n.timeSec > inter.timeSec);
      map[inter.id] = next ? next.timeSec : null;
    });
    return map;
  }, [interactions]);

  // Esc fecha a versão final
  useEffect(() => {
    if (!isFinalPreviewOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFinalPreviewOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFinalPreviewOpen]);
  const containerRef = useRef<HTMLDivElement>(null);
  const [blurActiveForIds, setBlurActiveForIds] = useState<Set<number>>(new Set());

  const isVideoBlurred = blurActiveForIds.size > 0;

  // Filtro por tipo na lista "Interações na Timeline"
  const [kindFilter, setKindFilter] = useState<string>('all');
  const kindLabels: Record<string, string> = {
    lead_form: 'Formulários',
    quiz: 'Quizzes',
    button: 'Botões',
    hotspot: 'Hotspots',
    image: 'Imagens',
    video: 'Vídeos',
    transition: 'Transições',
    react: 'Reações',
    score: 'Notas',
    guideline: 'Orientações',
  };
  const presentKinds = [...new Set(interactions.map(i => i.kind))];
  const kindFilters = [
    { value: 'all', label: 'Todos' },
    ...presentKinds.map(k => ({ value: k, label: kindLabels[k] || k })),
  ];
  const filteredInteractions = [...interactions]
    .filter(i => kindFilter === 'all' || i.kind === kindFilter)
    .sort((a, b) => a.timeSec - b.timeSec);

  useEffect(() => {
    onTimeUpdateRef.current = onTimeUpdate;
    onPlayingChangeRef.current = onPlayingChange;
  }, [onTimeUpdate, onPlayingChange]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;

    const onTime = () => onTimeUpdateRef.current(v.currentTime);
    const onDur = () => setDuration(v.duration);
    const onPlay = () => onPlayingChangeRef.current(true);
    const onPause = () => onPlayingChangeRef.current(false);

    v.addEventListener('timeupdate', onTime);
    v.addEventListener('loadedmetadata', onDur);
    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPause);

    return () => {
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('loadedmetadata', onDur);
      v.removeEventListener('play', onPlay);
      v.removeEventListener('pause', onPause);
    };
  }, [videoRef]);

  // Ao selecionar um card (no canvas ou na lista), leva o preview até o momento da interação
  useEffect(() => {
    if (selectedId == null) return;
    const inter = interactions.find(i => i.id === selectedId);
    if (!inter) return;
    const v = videoRef.current;
    if (v && Math.abs(v.currentTime - inter.timeSec) > 0.05) {
      v.currentTime = inter.timeSec;
      onTimeUpdateRef.current(inter.timeSec);
    }
    // Apenas quando a seleção muda — não re-buscar se timeSec for editado depois
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  return (
    <div className="flex flex-col h-full">
      {/* Video Preview */}
      <div 
        ref={containerRef}
        className="relative aspect-video bg-muted shrink-0 border-b border-border flex items-center justify-center overflow-hidden"
      >
        <video 
          ref={videoRef}
          src={video.videoUrl} 
          className={`w-full h-full transition-all duration-500 ${isVideoBlurred ? 'blur-md scale-105 opacity-50' : 'blur-0 scale-100 opacity-100'}`}
          onClick={togglePlay}
          crossOrigin="anonymous"
        />
        
        {/* Interaction Overlays */}
        {interactions.map(inter => (
          <VideoOverlay
            key={inter.id}
            interaction={{ ...inter, ...liveDrafts?.[inter.id], config: { ...inter.config, ...liveDrafts?.[inter.id]?.config } }}
            nextTimeSec={nextTimeByInteractionId[inter.id]}
            replayToken={selectedId === inter.id ? replayToken : undefined}
            branding={(video as any).branding}
            currentTime={currentTime}
            isPlaying={isPlaying}
            onPause={() => {
              if (videoRef.current) videoRef.current.pause();
              onPlayingChange(false);
            }}
            onPlay={() => {
              if (videoRef.current) videoRef.current.play();
              onPlayingChange(true);
            }}
            onLiveChange={onLiveChange}
            onStateChange={(id, visible, blurActive) => {
              setBlurActiveForIds(prev => {
                // Retorna o mesmo Set quando nada muda para não re-renderizar
                // (evita loop: callback inline muda de identidade a cada render)
                if (blurActive === prev.has(id)) return prev;
                const next = new Set(prev);
                if (blurActive) next.add(id);
                else next.delete(id);
                return next;
              });
            }}
            containerRef={containerRef}
            isSelected={selectedId === inter.id}
            onSelect={() => onSelect(inter.id)}
          />
        ))}

        {/* Grade da regra dos terços — só orientação visual, não captura clique */}
        {showThirdsGrid && (
          <div className="absolute inset-0 pointer-events-none z-10">
            <div className="absolute inset-y-0 left-1/3 w-px bg-white/40" />
            <div className="absolute inset-y-0 left-2/3 w-px bg-white/40" />
            <div className="absolute inset-x-0 top-1/3 h-px bg-white/40" />
            <div className="absolute inset-x-0 top-2/3 h-px bg-white/40" />
          </div>
        )}

        {/* Simple Play Overlay if paused */}
        {!isPlaying && (
          <div className="absolute inset-0 bg-background/30 flex items-center justify-center pointer-events-none">
            <div className="w-16 h-16 rounded-full bg-background/50 backdrop-blur border border-border flex items-center justify-center">
              <Play className="w-8 h-8 text-foreground ml-1 opacity-80" />
            </div>
          </div>
        )}
      </div>

      {/* Controls & Timeline */}
      <div className="p-4 border-b border-border shrink-0 bg-card/50">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={togglePlay} className="text-foreground hover:bg-accent rounded-full h-10 w-10">
              {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
            </Button>
            <div className="text-sm font-mono text-muted-foreground w-20">
              {formatTime(currentTime)} / {formatTime(duration)}
            </div>
            <VolumeControl volume={volume} muted={muted} onVolumeChange={(v: number) => { setVolume(v); if (v > 0 && muted) setMuted(false); }} onToggleMute={() => setMuted(m => !m)} />
          </div>
          
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowThirdsGrid(g => !g)}
              className={showThirdsGrid ? "text-foreground bg-accent" : "text-muted-foreground hover:text-foreground hover:bg-accent"}
              title={showThirdsGrid ? "Ocultar regra dos terços" : "Mostrar regra dos terços"}
              aria-pressed={showThirdsGrid}
            >
              <Grid3x3 className="w-4 h-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                // Pausa a edição antes de abrir: os dois players tocariam juntos.
                if (videoRef.current) videoRef.current.pause();
                onPlayingChange(false);
                setIsFinalPreviewOpen(true);
              }}
              className="text-muted-foreground hover:text-foreground hover:bg-accent"
              title="Ver como o usuário final"
            >
              <Eye className="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="icon" onClick={() => setIsExpanded(true)} className="text-muted-foreground hover:text-foreground hover:bg-accent" title="Expandir Timeline">
              <Maximize2 className="w-4 h-4" />
            </Button>
            <AddInteractionMenu videoId={video.id} currentTime={currentTime} disabled={isPlaying} onAdd={onSelect} />
          </div>
        </div>

        <Timeline 
          duration={duration} 
          currentTime={currentTime} 
          interactions={interactions} 
          onSeek={(t: number) => {
            if (videoRef.current) videoRef.current.currentTime = t;
            onTimeUpdate(t);
          }}
          onSelectMarker={onSelect}
          selectedId={selectedId}
        />
      </div>

      {/* Interactions List Panel */}
      <ScrollArea className="flex-1 bg-card/30">
        <div className="p-4 space-y-2">
          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-3">Interações na Timeline</h3>
          {interactions.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pb-2">
              {kindFilters.map(f => (
                <button
                  key={f.value}
                  onClick={() => setKindFilter(f.value)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                    kindFilter === f.value
                      ? 'bg-primary/15 border-primary/40 text-primary'
                      : 'border-border text-muted-foreground hover:text-foreground hover:bg-accent/50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
          {interactions.length === 0 ? (
            <div className="text-sm text-muted-foreground text-center py-8">Nenhuma interação. Pause o vídeo para adicionar.</div>
          ) : filteredInteractions.length === 0 ? (
            <div className="text-sm text-muted-foreground text-center py-8">Nenhuma interação deste tipo.</div>
          ) : (
            filteredInteractions.map(inter => (
              <InteractionListItem 
                key={inter.id} 
                interaction={inter} 
                isSelected={selectedId === inter.id}
                onClick={() => {
                  if (videoRef.current) {
                    videoRef.current.currentTime = inter.timeSec;
                  }
                  onSelect(inter.id);
                }}
              />
            ))
          )}
        </div>
      </ScrollArea>
      
      <TimelineExpanded 
        isOpen={isExpanded}
        onClose={() => setIsExpanded(false)}
        video={video}
        interactions={interactions}
        currentTime={currentTime}
        duration={duration}
        onTimeUpdate={(t) => {
          if (videoRef.current) videoRef.current.currentTime = t;
          onTimeUpdate(t);
        }}
        onPauseAndSeek={(t) => {
          // Authoritative frame stepping: pause the canonical editor video first,
          // then seek it, so both the editor preview and the expanded view land on the same frame.
          const v = videoRef.current;
          if (v) {
            v.pause();
            v.currentTime = t;
          }
          onPlayingChange(false);
          onTimeUpdate(t);
        }}
        isPlaying={isPlaying}
        onTogglePlay={togglePlay}
        selectedId={selectedId}
        onSelect={onSelect}
        volume={volume}
        muted={muted}
        onVolumeChange={(v: number) => { setVolume(v); if (v > 0 && muted) setMuted(false); }}
        onToggleMute={() => setMuted(m => !m)}
        liveDrafts={liveDrafts}
      />

      {/* Versão final: o mesmo player que o espectador usa, sem nada do editor. */}
      {isFinalPreviewOpen && (
        <div className="fixed inset-0 z-[100] bg-black">
          {/* O player ocupa a viewport inteira (é o mesmo de /watch), então os
              controles do modo ficam flutuando por cima. */}
          <VideoPlayer videoId={video.id} />
          <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between px-4 py-3 pointer-events-none bg-gradient-to-b from-black/70 to-transparent">
            <span className="text-sm text-white/80 pointer-events-none">
              Versão final — é assim que o usuário assiste e interage
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsFinalPreviewOpen(false)}
              className="text-white/80 hover:text-white hover:bg-white/10 rounded-full pointer-events-auto"
              title="Fechar (Esc)"
            >
              <X className="w-5 h-5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}


function Timeline({ duration, currentTime, interactions, onSeek, onSelectMarker, selectedId }: any) {
  const safeDuration = duration > 0 ? duration : 1;
  return (
    <div className="relative h-10 flex items-center select-none group">
      {/* Track */}
      <div 
        className="absolute left-0 right-0 h-2 bg-border rounded-full cursor-pointer overflow-hidden"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const p = (e.clientX - rect.left) / rect.width;
          onSeek(p * safeDuration);
        }}
      >
        <div 
          className="absolute left-0 top-0 bottom-0 bg-primary/50 transition-all duration-100" 
          style={{ width: `${(currentTime / safeDuration) * 100}%` }}
        />
      </div>

      {/* Markers */}
      {interactions.map((inter: Interaction) => {
        const leftP = (inter.timeSec / safeDuration) * 100;
        const isSelected = selectedId === inter.id;
        const meta = getInteractionMeta(inter.kind);
        return (
          <div 
            key={inter.id}
            className={`absolute top-1/2 -translate-y-1/2 -ml-2.5 w-5 h-5 rounded-full cursor-pointer shadow-lg transition-transform hover:scale-125 border-2 flex items-center justify-center text-black ${meta.bg} ${isSelected ? 'border-foreground scale-110 z-10' : 'border-background/50'}`}
            style={{ left: `${leftP}%` }}
            onClick={() => { onSeek(inter.timeSec); onSelectMarker(inter.id); }}
            title={inter.title}
          >
            <meta.icon className="w-2.5 h-2.5" />
          </div>
        );
      })}

      {/* Playhead */}
      <div 
        className="absolute top-1/2 -translate-y-1/2 -ml-2 w-4 h-4 rounded-full bg-foreground shadow-xl pointer-events-none transition-all duration-100"
        style={{ left: `${(currentTime / safeDuration) * 100}%` }}
      />
    </div>
  );
}


function InteractionListItem({ interaction, isSelected, onClick }: any) {
  const confirm = useConfirm();
  const deleteInt = useDeleteInteraction();
  const updateInt = useUpdateInteraction();
  const queryClient = useQueryClient();
  const meta = getInteractionMeta(interaction.kind);
  const Icon = meta.icon;
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(interaction.title);

  const commitTitle = async () => {
    setEditing(false);
    const next = draftTitle.trim();
    if (!next || next === interaction.title) {
      setDraftTitle(interaction.title);
      return;
    }
    await updateInt.mutateAsync({ id: interaction.id, data: { title: next } });
    queryClient.invalidateQueries({ queryKey: getListInteractionsQueryKey(interaction.videoId) });
  };

  const handleDelete = async (e: any) => {
    e.stopPropagation();
    const ok = await confirm({
      title: "Remover interação?",
      description: `"${interaction.title}" será removida deste vídeo. Não dá para desfazer.`,
      confirmLabel: "Remover",
      destructive: true,
      rememberKey: "delete-interaction",
    });
    if (!ok) return;
    await deleteInt.mutateAsync({ id: interaction.id });
    queryClient.invalidateQueries({ queryKey: getListInteractionsQueryKey(interaction.videoId) });
  };

  return (
    <div 
      onClick={onClick}
      className={`group flex items-center justify-between p-3 rounded-xl cursor-pointer transition-colors border ${isSelected ? 'bg-primary/10 border-primary/30 text-foreground' : 'bg-accent border-transparent text-muted-foreground hover:bg-accent/80'}`}
    >
      <div className="flex items-center gap-3">
        <div className={`p-1.5 rounded-md ${meta.bgSubtle} ${meta.color} ${isSelected ? 'ring-1 ring-current' : ''}`}>
          <Icon className="w-4 h-4" />
        </div>
        <div>
          {editing ? (
            <div className="relative flex items-center">
              <input
                autoFocus
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') commitTitle();
                  if (e.key === 'Escape') { setDraftTitle(interaction.title); setEditing(false); }
                }}
                placeholder="Novo nome..."
                className="peer text-sm font-medium bg-background border border-border rounded px-1.5 py-0.5 outline-none focus:border-primary/60 w-44 text-foreground placeholder:text-transparent relative z-10"
              />
              <span className="pointer-events-none absolute left-2 text-xs hidden peer-placeholder-shown:block peer-focus:hidden shimmer-text truncate max-w-[90%]">
                Novo nome...
              </span>
            </div>
          ) : (
            <div
              className="text-sm font-medium hover:underline decoration-dotted underline-offset-4 cursor-text"
              title="Clique para renomear"
              onClick={(e) => { e.stopPropagation(); setDraftTitle(interaction.title); setEditing(true); }}
            >
              {interaction.title}
            </div>
          )}
          <div className="text-xs font-mono opacity-60 mt-0.5">
            {formatTime(interaction.timeSec)}
            {typeof interaction.endTimeSec === 'number' && interaction.endTimeSec > interaction.timeSec && ` - ${formatTime(interaction.endTimeSec)}`}
          </div>
        </div>
      </div>
      <Button 
        variant="ghost" 
        size="icon" 
        onClick={handleDelete}
        className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive hover:bg-destructive/10 h-8 w-8 rounded-full transition-opacity"
      >
        <Trash2 className="w-4 h-4" />
      </Button>
    </div>
  );
}
