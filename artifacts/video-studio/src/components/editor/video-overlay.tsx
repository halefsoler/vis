import { useState, useEffect, useRef } from "react";
import { Interaction, Branding, useUpdateInteraction, getListInteractionsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { X, GripHorizontal } from "lucide-react";
import { LeadFormPreview, QuizPreview, ButtonPreview, ReactPreview, ScorePreview, GuidelinePreview } from "./interaction-node";
import { Button } from "@/components/ui/button";
import { ScaledContent } from "@/components/scaled-content";

interface VideoOverlayProps {
  interaction: Interaction;
  /** Início da próxima interação, usado para não empilhar cards no quadro. */
  nextTimeSec?: number | null;
  /**
   * Muda de valor para reproduzir a animação: o card sai com a animação de
   * saída e volta com a de entrada, para o usuário ver o efeito escolhido.
   */
  replayToken?: string;
  branding?: Branding;
  currentTime: number;
  isPlaying: boolean;
  onPause: () => void;
  onPlay: () => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
  isSelected: boolean;
  onSelect: () => void;
  onStateChange?: (id: number, visible: boolean, blurActive: boolean) => void;
  onLiveChange?: (id: number, draft: Partial<Interaction> | null) => void;
}

export function VideoOverlay({
  interaction,
  nextTimeSec,
  replayToken,
  branding,
  currentTime,
  isPlaying,
  onPause,
  onPlay,
  containerRef,
  isSelected,
  onSelect,
  onStateChange,
  onLiveChange
}: VideoOverlayProps) {
  const [pos, setPos] = useState({ x: interaction.x, y: interaction.y, w: interaction.width, h: interaction.height });
  const [dismissed, setDismissed] = useState(false);
  const [hasPaused, setHasPaused] = useState(false);
  const [renderVisible, setRenderVisible] = useState(false);
  const [isExiting, setIsExiting] = useState(false);
  const update = useUpdateInteraction();
  const queryClient = useQueryClient();

  const isDragging = useRef(false);
  
  // Update local pos if interaction changes, unless we are dragging
  useEffect(() => {
    if (!isDragging.current) {
      setPos({ x: interaction.x, y: interaction.y, w: interaction.width, h: interaction.height });
    }
  }, [interaction.x, interaction.y, interaction.width, interaction.height]);

  // Reprodução da animação sob demanda (ao selecionar ou trocar o efeito)
  const [replaySeq, setReplaySeq] = useState(0);
  const [replayExiting, setReplayExiting] = useState(false);
  const lastReplayToken = useRef(replayToken);
  useEffect(() => {
    if (replayToken === undefined || replayToken === lastReplayToken.current) return;
    lastReplayToken.current = replayToken;
    setReplayExiting(true);
    const t = setTimeout(() => {
      setReplayExiting(false);
      // Trocar a chave remonta o card e a animação de entrada roda de novo.
      setReplaySeq(s => s + 1);
    }, 320);
    return () => clearTimeout(t);
  }, [replayToken]);

  const action = interaction.action || (interaction.pauseOnShow ? 'pause' : 'blur'); // Fallback para antigo pauseOnShow
  
  // Determine visibility
  let endTime = interaction.endTimeSec || (interaction.timeSec + 8);
  if (action === 'blur') {
    endTime = interaction.timeSec + (interaction.blurDurationSec ?? 5);
  }
  // Sem fim explícito, a interação some quando a próxima começa — senão duas
  // marcadas em tempos diferentes apareceriam empilhadas no quadro.
  if (!interaction.endTimeSec && nextTimeSec != null && nextTimeSec > interaction.timeSec) {
    endTime = Math.min(endTime, nextTimeSec - 0.05);
  }
  const isVisibleTime = currentTime >= interaction.timeSec && currentTime <= endTime;
  const isVisible = isVisibleTime && !dismissed;
  const requestsBlur = isVisible && (action === 'pause_blur' || action === 'blur');

  // Notify parent of state changes
  useEffect(() => {
    if (onStateChange) {
      onStateChange(interaction.id, renderVisible, requestsBlur);
    }
  }, [interaction.id, renderVisible, requestsBlur, onStateChange]);

  // Handle delayed unmount for exit animation
  useEffect(() => {
    let t: NodeJS.Timeout;
    if (isVisibleTime && !dismissed) {
      setRenderVisible(true);
      setIsExiting(false);
    } else if (renderVisible) {
      setIsExiting(true);
      t = setTimeout(() => {
        setRenderVisible(false);
        setIsExiting(false);
      }, 300);
    }
    return () => { if (t) clearTimeout(t); };
  }, [isVisibleTime, dismissed, renderVisible]);

  // Reset dismissed state when we leave the window
  useEffect(() => {
    if (!isVisibleTime) {
      setDismissed(false);
      setHasPaused(false);
    }
  }, [isVisibleTime]);

  // Pause on show logic
  useEffect(() => {
    if (isVisible && !hasPaused && isPlaying && (action === 'pause' || action === 'pause_blur' || action === 'skip')) {
      onPause();
      setHasPaused(true);
    }
  }, [isVisible, hasPaused, isPlaying, action, onPause]);

  const savePos = async (nx: number, ny: number, nw: number, nh: number) => {
    try {
      await update.mutateAsync({
        id: interaction.id,
        data: { x: nx, y: ny, width: nw, height: nh }
      });
      await queryClient.invalidateQueries({ queryKey: getListInteractionsQueryKey(interaction.videoId) });
    } catch (e) {
      console.error(e);
    }
  };

  const handlePointerDown = (e: React.PointerEvent, type: 'move' | 'resize-br') => {
    e.stopPropagation();
    onSelect();
    isDragging.current = true;
    
    if (!containerRef.current) return;
    const container = containerRef.current.getBoundingClientRect();
    
    const startX = e.clientX;
    const startY = e.clientY;
    // Normaliza a caixa inicial: dados antigos podem estar fora da faixa válida
    const startW = Math.max(10, Math.min(100, pos.w));
    const startH = Math.max(10, Math.min(100, pos.h));
    const startPosX = Math.max(0, Math.min(100 - startW, pos.x));
    const startPosY = Math.max(0, Math.min(100 - startH, pos.y));

    const onPointerMove = (e: PointerEvent) => {
      const dx = ((e.clientX - startX) / container.width) * 100;
      const dy = ((e.clientY - startY) / container.height) * 100;

      if (type === 'move') {
        const nx = Math.max(0, Math.min(100 - startW, startPosX + dx));
        const ny = Math.max(0, Math.min(100 - startH, startPosY + dy));
        setPos(p => ({ ...p, x: nx, y: ny }));
        // Reflete o arrasto em tempo real no card do canvas
        onLiveChange?.(interaction.id, { x: nx, y: ny });
      } else {
        const nw = Math.max(10, Math.min(100 - startPosX, startW + dx));
        const nh = Math.max(10, Math.min(100 - startPosY, startH + dy));
        setPos(p => ({ ...p, w: nw, h: nh }));
        onLiveChange?.(interaction.id, { width: nw, height: nh });
      }
    };

    const cleanup = () => {
      isDragging.current = false;
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointercancel", onPointerCancel);
    };

    const onPointerUp = () => {
      cleanup();
      setPos(current => {
        savePos(current.x, current.y, current.w, current.h).finally(() => {
          onLiveChange?.(interaction.id, null);
        });
        return current;
      });
    };

    const onPointerCancel = () => {
      cleanup();
      onLiveChange?.(interaction.id, null);
    };

    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", onPointerCancel);
  };

  if (!renderVisible) {
    return null;
  }

  // Botões/hotspots: apenas o elemento em si, sem cartão de fundo.
  // No editor mantemos uma borda tracejada sutil ao passar o mouse/selecionar para arrastar/redimensionar.
  // Opacidade zero é pedido de card invisível: some também a moldura e a
  // sombra, senão sobra um retângulo desenhado em volta do nada.
  const config = interaction.config || {};
  const cardOpacityValue = config.opacity ?? 100;
  const isChromeless =
    interaction.kind === 'button' || interaction.kind === 'hotspot' || cardOpacityValue === 0;
  const cssVars = {
    "--primary": config.accentColor || branding?.primaryColor || "#10b981",
    "--bg": config.backgroundColor || branding?.backgroundColor || "#1c1c1c",
    "--text": config.textColor || branding?.textColor || "#ffffff",
    "--radius": `${config.borderRadius ?? branding?.borderRadius ?? 8}px`,
  } as React.CSSProperties;

  const getAnimClass = () => {
    if (isExiting || replayExiting) {
      switch(config.animationOut || 'fade') {
        case 'pop': return 'animate-out zoom-out-95 duration-300 ease-in-out';
        case 'slide': return 'animate-out slide-out-to-bottom-4 duration-300 ease-in-out';
        case 'none': return '';
        default: return 'animate-out fade-out duration-300 ease-in-out';
      }
    }
    switch(config.animationIn || 'pop') {
      case 'pop': return 'animate-in zoom-in-95 duration-500 ease-out';
      case 'slide': return 'animate-in slide-in-from-bottom-4 duration-500 ease-out';
      case 'none': return '';
      default: return 'animate-in fade-in duration-500 ease-out';
    }
  };

  const animClass = getAnimClass();
  const cardOpacity = cardOpacityValue;

  return (
    <div
      key={replaySeq}
      className={`absolute flex flex-col group overflow-visible pointer-events-auto ${isSelected ? 'z-30 shadow-2xl' : 'z-20 shadow-xl'} ${animClass}`}
      style={{
        left: `${Math.max(0, Math.min(100 - pos.w, pos.x))}%`,
        top: `${Math.max(0, Math.min(100 - pos.h, pos.y))}%`,
        width: `${pos.w}%`,
        height: `${pos.h}%`,
        ...cssVars
      }}
      onClick={(e) => { e.stopPropagation(); onSelect(); }}
    >
      <div
        className={`w-full h-full flex flex-col relative ${isChromeless ? 'overflow-visible border border-dashed' : 'border overflow-hidden'}`}
        style={{
          borderRadius: 'var(--radius)',
          borderColor: isSelected ? 'var(--primary)' : (isChromeless ? 'transparent' : 'rgba(255,255,255,0.1)'),
          boxShadow: isSelected && !isChromeless ? `0 0 0 1px var(--primary)` : 'none'
        }}
      >
        {/* Fundo do card: a opacidade vive aqui, numa camada atrás do conteúdo,
            para que os textos continuem legíveis com o card translúcido. */}
        {!isChromeless && (
          <div
            className="absolute inset-0 pointer-events-none"
            style={{ background: 'var(--bg)', opacity: cardOpacity / 100 }}
          />
        )}
        {/* Top Move Handle */}
        <div 
          className="absolute top-0 left-0 right-0 h-6 cursor-move flex items-center justify-center bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity z-10"
          onPointerDown={(e) => handlePointerDown(e, 'move')}
        >
          <GripHorizontal className="w-4 h-4 text-white/50" />
        </div>

        {/* Content */}
        <div
          className="flex-1 overflow-hidden relative"
          style={{ color: 'var(--text)', textAlign: config.textAlign ?? 'left' }}
        >
          <ScaledContent>
            {interaction.kind === 'quiz' ? (
              <QuizPreview config={config} interaction={interaction} isEditable={false} />
            ) : interaction.kind === 'react' ? (
              <ReactPreview config={config} isEditable={false} />
            ) : interaction.kind === 'score' ? (
              <ScorePreview config={config} isEditable={false} />
            ) : interaction.kind === 'guideline' ? (
              <GuidelinePreview config={config} isEditable={false} />
            ) : interaction.kind === 'button' ? (
              <ButtonPreview config={config} interaction={interaction} isEditable={false} />
            ) : (
              <LeadFormPreview config={config} interaction={interaction} isEditable={false} />
            )}
          </ScaledContent>
        </div>

        {/* Botão "Pular": faz parte da interação (ação skip) e por isso aparece
            no preview. O antigo "X" de dispensar era só do editor e saiu — a
            única alça do card aqui é o canto de redimensionar. */}
        {action === 'skip' && (
          <Button
            size="sm"
            className="absolute -top-3 -right-3 h-7 px-3 text-xs rounded-full bg-[var(--bg)] border border-white/10 shadow-xl opacity-0 group-hover:opacity-100 transition-opacity hover:scale-105 z-20"
            style={{ backgroundColor: 'var(--bg)', color: 'var(--text)' }}
            onClick={(e) => {
              e.stopPropagation();
              setDismissed(true);
              onPlay();
            }}
          >
            Pular
          </Button>
        )}

        {/* Resize Handle */}
        <div 
          className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize opacity-0 group-hover:opacity-100 transition-opacity z-20"
          onPointerDown={(e) => handlePointerDown(e, 'resize-br')}
        >
          <svg viewBox="0 0 10 10" className="w-full h-full text-white/50 p-0.5">
            <path d="M 8 10 L 10 8 L 10 10 Z M 4 10 L 10 4 L 10 6 L 6 10 Z M 0 10 L 10 0 L 10 2 L 2 10 Z" fill="currentColor"/>
          </svg>
        </div>
      </div>
    </div>
  );
}
