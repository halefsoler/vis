import { useEffect, useRef, useState, useCallback } from "react";
import { Video, Interaction, Branding, useUpdateInteraction } from "@workspace/api-client-react";
import { InteractionNode } from "./interaction-node";
import { useQueryClient } from "@tanstack/react-query";
import { getListInteractionsQueryKey } from "@workspace/api-client-react";
import { MousePointer2, Hand, ChevronDown, Minus, Plus, Maximize, Undo2, Redo2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";

import { AddInteractionMenu } from "./add-interaction-menu";
import { CommentNote } from "./comment-note";
import {
  useListComments,
  useCreateComment,
  useUpdateComment,
  useDeleteComment,
  getListCommentsQueryKey,
} from "@workspace/api-client-react";
import type { NewCommentDraft } from "./new-comment-dialog";

/**
 * Caixa do card no canvas. É independente da do preview do vídeo: enquanto o
 * card nunca foi ajustado aqui, os campos canvas* são nulos e os valores do
 * preview servem de ponto de partida.
 */
interface CanvasBox { x: number; y: number; w: number; h: number }

function canvasBox(inter: Interaction): CanvasBox {
  return {
    x: inter.canvasX ?? inter.x,
    y: inter.canvasY ?? inter.y,
    w: inter.canvasWidth ?? inter.width,
    h: inter.canvasHeight ?? inter.height,
  };
}

/** Diz se o elemento ainda tem para onde rolar no sentido do gesto. */
function canScrollBy(el: HTMLElement, deltaX: number, deltaY: number): boolean {
  const vertical = Math.abs(deltaY) >= Math.abs(deltaX);
  if (vertical) {
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 1) return false;
    return deltaY < 0 ? el.scrollTop > 0 : el.scrollTop < max - 1;
  }
  const max = el.scrollWidth - el.clientWidth;
  if (max <= 1) return false;
  return deltaX < 0 ? el.scrollLeft > 0 : el.scrollLeft < max - 1;
}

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
  /** Rascunho aguardando o clique que fixa a nota no canvas. */
  pendingComment?: NewCommentDraft | null;
  /** Avisa que o rascunho foi fixado (ou cancelado, com null). */
  onPendingCommentResolved?: (placed: boolean) => void;
}

export function CanvasArea({ video, branding, interactions, selectedId, currentTime, onSelect, onOpenComments, liveDrafts, onLiveChange, pendingComment, onPendingCommentResolved }: CanvasAreaProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const updateInteraction = useUpdateInteraction();
  const queryClient = useQueryClient();
  const updateTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  /**
   * Tamanho de layout do canvas, sem o zoom. Serve para converter medidas em
   * pixels — o tamanho fixo da nota de comentário, por exemplo — para as
   * porcentagens em que os conectores são desenhados.
   */
  const [canvasLayout, setCanvasLayout] = useState({ width: 0, height: 0 });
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
        // Panorâmica em qualquer ponto do canvas. O conteúdo rolável de um card
        // só fica com o gesto se realmente puder rolar naquela direção — assim
        // dois dedos no trackpad sempre navegam o canvas, mesmo sobre um card.
        const target = e.target as Element;
        const scrollable = target.closest('[data-node-scroll="true"]');
        const consumesGesture =
          scrollable instanceof HTMLElement && canScrollBy(scrollable, e.deltaX, e.deltaY);
        if (!consumesGesture) {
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
    if (pendingComment) {
      // No modo de fixar, o clique no canvas define onde a nota entra.
      void placePendingComment(e.clientX, e.clientY);
      return;
    }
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

  const handleDragConnectStart = (
    e: React.PointerEvent,
    originId: number,
    side: 'top' | 'right' | 'bottom' | 'left' = 'right',
  ) => {
    if (!containerRef.current) return;
    
    const node = interactions.find(n => n.id === originId);
    if (!node) return;

    // A linha nasce na borda de onde o usuário puxou, e não sempre à direita.
    const nodeBox = canvasBox(node);
    const anchors = {
      top: { x: nodeBox.x + nodeBox.w / 2, y: nodeBox.y },
      right: { x: nodeBox.x + nodeBox.w, y: nodeBox.y + nodeBox.h / 2 },
      bottom: { x: nodeBox.x + nodeBox.w / 2, y: nodeBox.y + nodeBox.h },
      left: { x: nodeBox.x, y: nodeBox.y + nodeBox.h / 2 },
    };
    const startX = anchors[side].x;
    const startY = anchors[side].y;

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

  // Histórico de mover/redimensionar no canvas. Guarda a caixa antes e depois
  // de cada gesto; desfazer/refazer é só regravar uma das duas.
  type BoxChange = { id: number; before: CanvasBox; after: CanvasBox };
  const undoStack = useRef<BoxChange[]>([]);
  const redoStack = useRef<BoxChange[]>([]);
  // Espelha o tamanho das pilhas em estado para os botões acompanharem.
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });
  const bumpHistory = () =>
    setHistoryCounts({ undo: undoStack.current.length, redo: redoStack.current.length });

  // --- Comentários fixados no canvas ---
  const { data: comments = [] } = useListComments(video.id, {
    query: { queryKey: getListCommentsQueryKey(video.id) },
  });
  const createComment = useCreateComment();
  const updateComment = useUpdateComment();
  const deleteComment = useDeleteComment();
  const refreshComments = () =>
    queryClient.invalidateQueries({ queryKey: getListCommentsQueryKey(video.id) });

  const placedComments = comments.filter(c => c.canvasX != null && c.canvasY != null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const read = () => setCanvasLayout({ width: el.offsetWidth, height: el.offsetHeight });
    read();
    // offsetWidth ignora o transform, então o zoom não dispara — e nem precisa:
    // a conversão abaixo já leva o `scale` em conta.
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /** Largura da nota de comentário (w-56) convertida para porcentagem do canvas. */
  const commentWidthPct =
    canvasLayout.width > 0 ? ((224 / scale) / canvasLayout.width) * 100 : 0;
  /** Meio do cabeçalho da nota: ponto de saída estável, não depende do texto. */
  const commentAnchorPct =
    canvasLayout.height > 0 ? ((18 / scale) / canvasLayout.height) * 100 : 0;

  /** Converte um clique da tela em coordenadas do canvas (em %). */
  const pointToCanvasPercent = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * 100,
      y: ((clientY - rect.top) / rect.height) * 100,
    };
  };

  const placePendingComment = async (clientX: number, clientY: number) => {
    if (!pendingComment) return;
    const point = pointToCanvasPercent(clientX, clientY);
    if (!point) return;
    try {
      await createComment.mutateAsync({
        id: video.id,
        data: {
          author: pendingComment.author,
          // O texto é escrito no próprio card, depois de fixado.
          body: pendingComment.body,
          timeSec: pendingComment.timeSec,
          canvasX: point.x,
          canvasY: point.y,
          interactionIds: [],
        },
      });
      await refreshComments();
      onPendingCommentResolved?.(true);
    } catch (e) {
      console.error(e);
      onPendingCommentResolved?.(false);
    }
  };

  const moveComment = async (id: number, x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    await updateComment.mutateAsync({ id, data: { canvasX: x, canvasY: y } });
    await refreshComments();
  };

  const editCommentBody = async (id: number, body: string) => {
    await updateComment.mutateAsync({ id, data: { body } });
    await refreshComments();
  };

  const toggleCommentLink = async (id: number, interactionId: number) => {
    const comment = comments.find(c => c.id === id);
    if (!comment) return;
    const current = comment.interactionIds ?? [];
    const next = current.includes(interactionId)
      ? current.filter(i => i !== interactionId)
      : [...current, interactionId];
    await updateComment.mutateAsync({ id, data: { interactionIds: next } });
    await refreshComments();
  };

  const removeComment = async (id: number) => {
    await deleteComment.mutateAsync({ id });
    await refreshComments();
  };

  // Esc cancela o modo de fixar
  useEffect(() => {
    if (!pendingComment) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onPendingCommentResolved?.(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingComment, onPendingCommentResolved]);

  const applyBox = useCallback(
    async (id: number, box: CanvasBox) => {
      await updateInteraction.mutateAsync({
        id,
        data: { canvasX: box.x, canvasY: box.y, canvasWidth: box.w, canvasHeight: box.h },
      });
      await queryClient.invalidateQueries({ queryKey: getListInteractionsQueryKey(video.id) });
      onLiveChange?.(id, null);
    },
    [updateInteraction, queryClient, video.id, onLiveChange],
  );

  const undo = useCallback(() => {
    const entry = undoStack.current.pop();
    if (!entry) return;
    redoStack.current.push(entry);
    bumpHistory();
    void applyBox(entry.id, entry.before);
  }, [applyBox]);

  const redo = useCallback(() => {
    const entry = redoStack.current.pop();
    if (!entry) return;
    undoStack.current.push(entry);
    bumpHistory();
    void applyBox(entry.id, entry.after);
  }, [applyBox]);

  const handleUpdateBox = (id: number, x: number, y: number, w: number, h: number, from?: CanvasBox) => {
    // Guarda: um valor inválido aqui gravaria null no banco e "perderia" o card.
    if (![x, y, w, h].every(Number.isFinite)) {
      console.warn('[canvas] caixa inválida ignorada', { id, x, y, w, h });
      return;
    }
    if (updateTimeout.current) clearTimeout(updateTimeout.current);

    // A caixa anterior vem do próprio gesto; o cache é só o plano B.
    const inter = interactions.find(i => i.id === id);
    const before = from ?? (inter ? canvasBox(inter) : null);

    updateTimeout.current = setTimeout(() => {
      const after: CanvasBox = { x, y, w, h };
      // Grava só nos campos do canvas: a caixa no preview do vídeo é outra e
      // não deve mudar porque o card foi reorganizado ou redimensionado aqui.
      updateInteraction.mutateAsync({
        id,
        data: { canvasX: x, canvasY: y, canvasWidth: w, canvasHeight: h }
      }).then(async () => {
        await queryClient.invalidateQueries({ queryKey: getListInteractionsQueryKey(video.id) });
        // Servidor já tem a posição: descarta o rascunho ao vivo
        onLiveChange?.(id, null);

        const moved =
          before &&
          (before.x !== after.x || before.y !== after.y ||
           before.w !== after.w || before.h !== after.h);
        if (moved) {
          undoStack.current.push({ id, before, after });
          // Um passo novo invalida o caminho de refazer, como em qualquer editor.
          redoStack.current = [];
          if (undoStack.current.length > 50) undoStack.current.shift();
          bumpHistory();
        }
      });
    }, 500);
  };

  // Cmd/Ctrl+Z desfaz; com Shift (ou Ctrl+Y) refaz.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (key === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo]);

  // Posições ao vivo durante drag/resize, para os conectores seguirem o card imediatamente
  const [liveBoxes, setLiveBoxes] = useState<Record<number, { x: number; y: number; w: number; h: number }>>({});
  const handleLiveBoxChange = (id: number, box: { x: number; y: number; w: number; h: number } | null) => {
    // Nada é espelhado no preview: posição e tamanho são próprios de cada lado.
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
        const cb = inter ? canvasBox(inter) : null;
        if (!inter || !cb || (cb.x === box.x && cb.y === box.y && cb.w === box.w && cb.h === box.h)) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [interactions]);

  // No canvas os cards usam a caixa do canvas, não a do preview.
  const sortedInteractions = [...interactions]
    .sort((a, b) => a.timeSec - b.timeSec)
    .map(inter => {
      const box = liveBoxes[inter.id] ?? canvasBox(inter);
      return {
        ...inter,
        x: box.x, y: box.y, width: box.w, height: box.h,
        // A caixa do preview segue junto: é nela que a regra dos terços atua.
        previewBox: { x: inter.x, y: inter.y, w: inter.width, h: inter.height },
      };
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
        // Sem valor inline no modo seleção: estilo inline venceria a folha do
        // ponteiro customizado e devolveria a seta do sistema dentro do canvas.
        ...(pendingComment
          ? { cursor: 'crosshair' }
          : effectivePanMode
            ? { cursor: isDraggingCanvas.current ? 'grabbing' : 'grab' }
            : {}),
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
          onClick={undo}
          disabled={historyCounts.undo === 0}
          className="px-3 h-full flex items-center justify-center transition-colors border-r border-border text-muted-foreground hover:text-foreground hover:bg-accent/50 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
          title="Desfazer (⌘Z)"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          onClick={redo}
          disabled={historyCounts.redo === 0}
          className="px-3 h-full flex items-center justify-center transition-colors border-r border-border text-muted-foreground hover:text-foreground hover:bg-accent/50 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
          title="Refazer (⇧⌘Z)"
        >
          <Redo2 className="w-4 h-4" />
        </button>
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
          // Cards podem ficar fora de 0-100: os conectores precisam desenhar lá.
          style={{ overflow: 'visible' }}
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

        {/* Linhas dos comentários até os cards vinculados */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          style={{ overflow: 'visible' }}
        >
          {/* Repetido de propósito: assim esta camada não depende de o bloco
              de conectores dos cards estar montado para animar. */}
          <style>{`
            @keyframes line-flow {
              from { stroke-dashoffset: 32; }
              to { stroke-dashoffset: 0; }
            }
          `}</style>
          {placedComments.flatMap(comment =>
            (comment.interactionIds ?? []).map(interId => {
              const target = sortedInteractions.find(i => i.id === interId);
              if (!target) return null;

              const noteLeft = comment.canvasX ?? 0;
              const noteRight = noteLeft + commentWidthPct;
              const targetCx = target.x + target.width / 2;
              // A linha sai pelo lado da nota que aponta para o card. Saindo
              // sempre pelo mesmo canto, ela atravessaria a própria nota.
              const fromRight = targetCx > noteRight;
              const x1 = fromRight ? noteRight : noteLeft;
              const y1 = (comment.canvasY ?? 0) + commentAnchorPct;
              // Chega na borda do card que estiver voltada para a nota, não no
              // centro: mirar no centro faz a linha entrar por baixo do card.
              const x2 = x1 < targetCx ? target.x : target.x + target.width;
              const y2 = target.y + target.height / 2;

              // Mesmas tangentes horizontais dos conectores entre cards, para
              // as duas famílias de linha terem o mesmo gesto.
              const reach = Math.max(4, Math.abs(x2 - x1) / 3);
              const cp1x = fromRight ? x1 + reach : x1 - reach;
              const cp2x = x2 > x1 ? x2 - reach : x2 + reach;
              const d = `M ${x1} ${y1} C ${cp1x} ${y1} ${cp2x} ${y2} ${x2} ${y2}`;

              return (
                <g key={`comment-${comment.id}-${interId}`}>
                  <path
                    d={d}
                    fill="none"
                    stroke="rgba(251, 191, 36, 0.3)"
                    strokeWidth={1.5 / scale}
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke="rgba(251, 191, 36, 0.85)"
                    strokeWidth={1.5 / scale}
                    strokeDasharray="4 8"
                    vectorEffect="non-scaling-stroke"
                    style={{ animation: 'line-flow 1.4s linear infinite' }}
                  />
                </g>
              );
            }),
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
        {sortedInteractions.map((inter) => {
          // O rascunho ao vivo do preview não pode trazer a caixa: ela é do
          // quadro do vídeo e moveria/redimensionaria o card daqui junto.
          const {
            x: _dx, y: _dy, width: _dw, height: _dh, ...draft
          } = liveDrafts?.[inter.id] ?? {};
          return (
          <InteractionNode
            key={inter.id}
            interaction={{ ...inter, ...draft, config: { ...inter.config, ...draft.config } }}
            previewBox={inter.previewBox}
            branding={branding}
            containerRef={containerRef}
            isSelected={selectedId === inter.id}
            onUpdateBox={(x, y, w, h, from) => handleUpdateBox(inter.id, x, y, w, h, from)}
            onSelect={() => onSelect(inter.id)}
            onDragConnectStart={handleDragConnectStart}
            onLiveBoxChange={handleLiveBoxChange}
            onOpenComments={onOpenComments}
            onLiveChange={onLiveChange}
          />
          );
        })}

        {/* Notas de comentário fixadas */}
        {placedComments.map(comment => (
          <CommentNote
            key={comment.id}
            comment={comment}
            scale={scale}
            containerRef={containerRef}
            onMove={(x, y) => void moveComment(comment.id, x, y)}
            onBodyChange={body => void editCommentBody(comment.id, body)}
            onToggleLink={interId => void toggleCommentLink(comment.id, interId)}
            onDelete={() => void removeComment(comment.id)}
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
