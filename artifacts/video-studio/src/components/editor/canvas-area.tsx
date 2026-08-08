import { useEffect, useRef, useState, useCallback } from "react";
import { Video, Interaction, Branding, useUpdateInteraction } from "@workspace/api-client-react";
import { InteractionNode } from "./interaction-node";
import { useQueryClient } from "@tanstack/react-query";
import { getListInteractionsQueryKey } from "@workspace/api-client-react";
import { MousePointer2, Hand, ChevronDown, Minus, Plus, Maximize } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";

import { AddInteractionMenu } from "./add-interaction-menu";

interface CanvasAreaProps {
  video: Video;
  branding?: Branding;
  interactions: Interaction[];
  selectedId: number | null;
  currentTime: number;
  onSelect: (id: number | null) => void;
  onOpenComments: () => void;
  liveDrafts?: Record<number, Partial<Interaction>>;
  onLiveChange?: (id: number, draft: Partial<Interaction> | null) => void;
}

export function CanvasArea({ video, branding, interactions, selectedId, currentTime, onSelect, onOpenComments, liveDrafts, onLiveChange }: CanvasAreaProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const updateInteraction = useUpdateInteraction();
  const queryClient = useQueryClient();
  const updateTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanMode, setIsPanMode] = useState(false);
  const [isSpacePressed, setIsSpacePressed] = useState(false);

  const [tempConnection, setTempConnection] = useState<{ originId: number, startX: number, startY: number, currentX: number, currentY: number } | null>(null);
  const [menuPos, setMenuPos] = useState<{ x: number, y: number, originId: number, timeSec: number } | null>(null);

  // handle spacebar for pan mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        const target = e.target as HTMLElement;
        if (target && (target.closest?.('input, textarea, select, button, [contenteditable="true"]') || target.isContentEditable)) {
          return;
        }
        setIsSpacePressed(true);
        e.preventDefault(); // Prevent page scroll
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpacePressed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const effectivePanMode = isPanMode || isSpacePressed;

  // wheel listener for zoom and pan
  useEffect(() => {
    const wrapper = outerRef.current;
    if (!wrapper) return;

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        // Zoom
        const zoomSensitivity = 0.005;
        const delta = -e.deltaY * zoomSensitivity;
        
        setScale(prevScale => {
          const newScale = Math.max(0.25, Math.min(3, prevScale * Math.exp(delta)));
          
          const rect = wrapper.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;

          setPan(prevPan => {
            const newOx = mx - ((mx - prevPan.x) / prevScale) * newScale;
            const newOy = my - ((my - prevPan.y) / prevScale) * newScale;
            return { x: newOx, y: newOy };
          });

          return newScale;
        });
      } else {
        // Pan everywhere on the canvas, except inside scrollable node content
        const target = e.target as Element;
        const scrollable = target.closest('[data-node-scroll="true"]');
        if (!scrollable) {
          e.preventDefault();
          setPan(prev => ({
            x: prev.x - e.deltaX,
            y: prev.y - e.deltaY
          }));
        }
      }
    };

    wrapper.addEventListener('wheel', onWheel, { passive: false });
    return () => wrapper.removeEventListener('wheel', onWheel);
  }, []);

  const isDraggingCanvas = useRef(false);
  const lastMousePos = useRef({ x: 0, y: 0 });

  const handlePointerDown = (e: React.PointerEvent) => {
    if (effectivePanMode) {
      isDraggingCanvas.current = true;
      lastMousePos.current = { x: e.clientX, y: e.clientY };
      e.currentTarget.setPointerCapture(e.pointerId);
    } else {
      if (e.target === outerRef.current || e.target === containerRef.current) {
        // Deselect only on pointer-up without meaningful movement (see handlePointerUp)
        pendingDeselect.current = { x: e.clientX, y: e.clientY };
      }
    }
  };

  const pendingDeselect = useRef<{ x: number; y: number } | null>(null);

  const handlePointerMove = (e: React.PointerEvent) => {
    if (isDraggingCanvas.current && effectivePanMode) {
      const dx = e.clientX - lastMousePos.current.x;
      const dy = e.clientY - lastMousePos.current.y;
      setPan(prev => ({ x: prev.x + dx, y: prev.y + dy }));
      lastMousePos.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (isDraggingCanvas.current) {
      isDraggingCanvas.current = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
    if (pendingDeselect.current) {
      const moved = Math.hypot(e.clientX - pendingDeselect.current.x, e.clientY - pendingDeselect.current.y);
      if (moved < 5) onSelect(null);
      pendingDeselect.current = null;
    }
  };

  const zoomTo = (newScale: number) => {
    setScale(prevScale => {
      const wrapper = outerRef.current;
      if (!wrapper) return newScale;
      const rect = wrapper.getBoundingClientRect();
      const mx = rect.width / 2;
      const my = rect.height / 2;

      setPan(prevPan => {
        const newOx = mx - ((mx - prevPan.x) / prevScale) * newScale;
        const newOy = my - ((my - prevPan.y) / prevScale) * newScale;
        return { x: newOx, y: newOy };
      });
      return newScale;
    });
  };

  const resetZoomAndPan = () => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  };

  const handleDragConnectStart = (e: React.PointerEvent, originId: number) => {
    if (!containerRef.current) return;
    
    const node = interactions.find(n => n.id === originId);
    if (!node) return;
    
    const startX = node.x + node.width;
    const startY = node.y + (node.height / 2);

    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);

    // Initial state matching the start position
    setTempConnection({
      originId,
      startX,
      startY,
      currentX: startX,
      currentY: startY
    });
    setMenuPos(null);

    const onPointerMove = (ev: PointerEvent) => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const xPercent = ((ev.clientX - rect.left) / rect.width) * 100;
      const yPercent = ((ev.clientY - rect.top) / rect.height) * 100;
      
      setTempConnection(prev => prev ? { ...prev, currentX: xPercent, currentY: yPercent } : null);
    };

    const cleanup = (pointerId?: number) => {
      if (pointerId !== undefined) {
        try { target.releasePointerCapture(pointerId); } catch(e) {}
      }
      target.removeEventListener('pointermove', onPointerMove);
      target.removeEventListener('pointerup', onPointerUp);
      target.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown);
    };

    const onKeyDown = (k: KeyboardEvent) => {
      if (k.key === 'Escape') {
        cleanup();
        setTempConnection(null);
      }
    };

    const onPointerCancel = (ev: PointerEvent) => {
      cleanup(ev.pointerId);
      setTempConnection(null);
    };

    const onPointerUp = (ev: PointerEvent) => {
      cleanup(ev.pointerId);
      
      setTempConnection(current => {
        if (current) {
          // Hide pointer capture temporarily so elementFromPoint works correctly
          const oldDisplay = (target as HTMLElement).style.display;
          (target as HTMLElement).style.display = 'none';
          const el = document.elementFromPoint(ev.clientX, ev.clientY);
          (target as HTMLElement).style.display = oldDisplay;

          const isOverNode = el?.closest('[data-node="true"]');
          const isInsideCanvas = !!(el && containerRef.current && containerRef.current.contains(el));
          if (!isOverNode && isInsideCanvas) {
            const sorted = [...interactions].sort((a, b) => a.timeSec - b.timeSec);
            const originIdx = sorted.findIndex(n => n.id === originId);
            let timeSec = node.timeSec + 5;
            if (originIdx !== -1 && originIdx < sorted.length - 1) {
               timeSec = (node.timeSec + sorted[originIdx+1].timeSec) / 2;
            }
            if (video.durationSec) timeSec = Math.min(video.durationSec, timeSec);

            setMenuPos({
              x: current.currentX,
              y: current.currentY,
              originId,
              timeSec
            });
          }
        }
        return null;
      });
    };

    target.addEventListener('pointermove', onPointerMove);
    target.addEventListener('pointerup', onPointerUp);
    target.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('keydown', onKeyDown);
  };

  const handleUpdateBox = (id: number, x: number, y: number, w: number, h: number) => {
    if (updateTimeout.current) clearTimeout(updateTimeout.current);
    
    updateTimeout.current = setTimeout(() => {
      updateInteraction.mutateAsync({
        id,
        data: { x, y, width: w, height: h }
      }).then(async () => {
        await queryClient.invalidateQueries({ queryKey: getListInteractionsQueryKey(video.id) });
        // Servidor já tem a posição: descarta o rascunho ao vivo
        onLiveChange?.(id, null);
      });
    }, 500);
  };

  // Posições ao vivo durante drag/resize, para os conectores seguirem o card imediatamente
  const [liveBoxes, setLiveBoxes] = useState<Record<number, { x: number; y: number; w: number; h: number }>>({});
  const handleLiveBoxChange = (id: number, box: { x: number; y: number; w: number; h: number } | null) => {
    // Espelha o arrasto do card no preview do vídeo em tempo real
    if (box) {
      onLiveChange?.(id, { x: box.x, y: box.y, width: box.w, height: box.h });
    }
    setLiveBoxes(prev => {
      if (box === null) {
        if (!(id in prev)) return prev;
        const { [id]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [id]: box };
    });
  };

  // Quando o servidor confirma a nova posição, remove a sobreposição ao vivo
  useEffect(() => {
    setLiveBoxes(prev => {
      let changed = false;
      const next: typeof prev = { ...prev };
      for (const idStr of Object.keys(prev)) {
        const id = Number(idStr);
        const inter = interactions.find(i => i.id === id);
        const box = prev[id];
        if (!inter || (inter.x === box.x && inter.y === box.y && inter.width === box.w && inter.height === box.h)) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [interactions]);

  const sortedInteractions = [...interactions]
    .sort((a, b) => a.timeSec - b.timeSec)
    .map(inter => {
      const live = liveBoxes[inter.id];
      return live ? { ...inter, x: live.x, y: live.y, width: live.w, height: live.h } : inter;
    });

  return (
    <div 
      className="absolute inset-0 bg-background overflow-hidden"
      ref={outerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      style={{
        backgroundImage: 'radial-gradient(hsl(var(--muted-foreground) / 0.15) 1px, transparent 1px)',
        backgroundSize: `${24 * scale}px ${24 * scale}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
        cursor: effectivePanMode ? (isDraggingCanvas.current ? 'grabbing' : 'grab') : 'default'
      }}
    >
      <div 
        className="absolute top-4 right-4 z-50 flex items-center bg-card/90 backdrop-blur border border-border rounded-full shadow-lg overflow-hidden h-10"
      >
        <DropdownMenu>
          <DropdownMenuTrigger className="px-4 hover:bg-accent text-sm text-foreground font-medium border-r border-border h-full flex items-center outline-none transition-colors">
            {Math.round(scale * 100)}%
            <ChevronDown className="w-3.5 h-3.5 ml-1.5 opacity-50" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40 bg-card border-border text-foreground">
            <DropdownMenuItem onClick={() => zoomTo(Math.min(3, scale + 0.1))} className="cursor-pointer hover:bg-accent">
              <Plus className="w-4 h-4 mr-2" /> Aumentar
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => zoomTo(Math.max(0.25, scale - 0.1))} className="cursor-pointer hover:bg-accent">
              <Minus className="w-4 h-4 mr-2" /> Diminuir
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-border" />
            <DropdownMenuItem onClick={() => zoomTo(0.5)} className="cursor-pointer hover:bg-accent">
              50%
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => zoomTo(1)} className="cursor-pointer hover:bg-accent">
              100%
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => zoomTo(2)} className="cursor-pointer hover:bg-accent">
              200%
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-border" />
            <DropdownMenuItem onClick={resetZoomAndPan} className="cursor-pointer hover:bg-accent">
              <Maximize className="w-4 h-4 mr-2" /> Ajustar
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <button
          onClick={() => setIsPanMode(false)}
          className={`px-3 h-full flex items-center justify-center transition-colors border-r border-border ${!isPanMode ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'}`}
          title="Modo Seleção"
        >
          <MousePointer2 className="w-4 h-4" />
        </button>
        <button
          onClick={() => setIsPanMode(true)}
          className={`px-3 h-full flex items-center justify-center transition-colors ${isPanMode ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'}`}
          title="Modo Mão (Espaço)"
        >
          <Hand className="w-4 h-4" />
        </button>
      </div>

      <div 
        ref={containerRef}
        className={`absolute inset-0 w-full h-full ${effectivePanMode ? 'pointer-events-none' : ''}`}
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
          transformOrigin: '0 0',
        }}
      >
        {interactions.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="px-4 py-2 rounded-full bg-accent/50 border border-border text-muted-foreground text-sm backdrop-blur pointer-events-none select-none z-10">
              Pause o vídeo e clique em Adicionar para criar uma interação
            </div>
          </div>
        )}

        {/* Connection Lines & Add Buttons */}
        <svg 
          className="absolute inset-0 w-full h-full pointer-events-none" 
          viewBox="0 0 100 100" 
          preserveAspectRatio="none"
        >
          <style>{`
            @keyframes line-flow {
              from { stroke-dashoffset: 32; }
              to { stroke-dashoffset: 0; }
            }
          `}</style>
          {sortedInteractions.map((inter, i) => {
            if (i === sortedInteractions.length - 1) return null;
            const next = sortedInteractions[i + 1];
            
            const x1 = inter.x + inter.width;
            const y1 = inter.y + (inter.height / 2);
            const x2 = next.x;
            const y2 = next.y + (next.height / 2);
            
            // Curve control points
            const cp1x = x1 + Math.max(5, (x2 - x1) / 3);
            const cp2x = x2 - Math.max(5, (x2 - x1) / 3);
            const pathData = `M ${x1} ${y1} C ${cp1x} ${y1} ${cp2x} ${y2} ${x2} ${y2}`;

            return (
              <g key={`line-group-${inter.id}-${next.id}`}>
                {/* Base Line */}
                <path
                  d={pathData}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.3)"
                  strokeWidth={1.5 / scale}
                  vectorEffect="non-scaling-stroke"
                />
                {/* Flow Animation */}
                <path
                  d={pathData}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.8)"
                  strokeWidth={1.5 / scale}
                  strokeDasharray="4 8"
                  vectorEffect="non-scaling-stroke"
                  style={{ animation: 'line-flow 1s linear infinite' }}
                />
              </g>
            );
          })}
          
          {/* Temporary Drag Connection Line */}
          {tempConnection && (
            <g>
              <path
                d={`M ${tempConnection.startX} ${tempConnection.startY} C ${tempConnection.startX + Math.max(5, (tempConnection.currentX - tempConnection.startX) / 3)} ${tempConnection.startY} ${tempConnection.currentX - Math.max(5, (tempConnection.currentX - tempConnection.startX) / 3)} ${tempConnection.currentY} ${tempConnection.currentX} ${tempConnection.currentY}`}
                fill="none"
                stroke="rgba(255, 255, 255, 0.3)"
                strokeWidth={1.5 / scale}
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={`M ${tempConnection.startX} ${tempConnection.startY} C ${tempConnection.startX + Math.max(5, (tempConnection.currentX - tempConnection.startX) / 3)} ${tempConnection.startY} ${tempConnection.currentX - Math.max(5, (tempConnection.currentX - tempConnection.startX) / 3)} ${tempConnection.currentY} ${tempConnection.currentX} ${tempConnection.currentY}`}
                fill="none"
                stroke="rgba(255, 255, 255, 0.8)"
                strokeWidth={1.5 / scale}
                strokeDasharray="4 8"
                vectorEffect="non-scaling-stroke"
                style={{ animation: 'line-flow 1s linear infinite' }}
              />
            </g>
          )}
        </svg>

        {/* Floating Add Buttons */}
        {sortedInteractions.length > 0 && (
          <div className="absolute inset-0 w-full h-full pointer-events-none">
            {/* Add between nodes */}
            {sortedInteractions.map((inter, i) => {
              if (i === sortedInteractions.length - 1) return null;
              const next = sortedInteractions[i + 1];
              
              const x1 = inter.x + inter.width;
              const y1 = inter.y + (inter.height / 2);
              const x2 = next.x;
              const y2 = next.y + (next.height / 2);

              // Midpoint of the bezier curve (approximate with linear midpoint for simplicity in positioning the button)
              const midX = (x1 + x2) / 2;
              const midY = (y1 + y2) / 2;
              const midTime = (inter.timeSec + next.timeSec) / 2;

              return (
                <div 
                  key={`add-between-${inter.id}-${next.id}`}
                  className="absolute pointer-events-auto"
                  style={{ 
                    left: `${midX}%`, 
                    top: `${midY}%`,
                    transform: `translate(-50%, -50%) scale(${1 / scale})`
                  }}
                >
                  <AddInteractionMenu
                    videoId={video.id}
                    currentTime={midTime}
                    onAdd={onSelect}
                    defaultPosition={{ x: midX - 15, y: midY - 20 }}
                    trigger={
                      <button className="w-6 h-6 rounded-full bg-card border border-border text-muted-foreground hover:text-primary hover:border-primary/50 flex items-center justify-center shadow-lg transition-colors group">
                        <Plus className="w-3.5 h-3.5 group-hover:scale-110 transition-transform" />
                      </button>
                    }
                  />
                </div>
              );
            })}

          </div>
        )}

        {/* Render ALL interactions */}
        {sortedInteractions.map((inter) => (
          <InteractionNode 
            key={inter.id}
            interaction={{ ...inter, ...liveDrafts?.[inter.id], config: { ...inter.config, ...liveDrafts?.[inter.id]?.config } }}
            branding={branding}
            containerRef={containerRef}
            isSelected={selectedId === inter.id}
            onUpdateBox={(x, y, w, h) => handleUpdateBox(inter.id, x, y, w, h)}
            onSelect={() => onSelect(inter.id)}
            onDragConnectStart={handleDragConnectStart}
            onLiveBoxChange={handleLiveBoxChange}
            onOpenComments={onOpenComments}
            onLiveChange={onLiveChange}
          />
        ))}

        {/* Temporary Drag Drop Menu */}
        {menuPos && (
          <div 
            className="absolute pointer-events-auto"
            style={{ 
              left: `${menuPos.x}%`, 
              top: `${menuPos.y}%`,
              transform: `translate(-50%, -50%) scale(${1 / scale})`
            }}
          >
            <AddInteractionMenu
              videoId={video.id}
              currentTime={menuPos.timeSec}
              open={true}
              onOpenChange={(open) => {
                if (!open) setMenuPos(null);
              }}
              onAdd={(id) => {
                setMenuPos(null);
                onSelect(id);
              }}
              defaultPosition={{ x: menuPos.x, y: menuPos.y }}
              trigger={<div className="w-0 h-0 pointer-events-none opacity-0" />}
            />
          </div>
        )}
      </div>
    </div>
  );
}
