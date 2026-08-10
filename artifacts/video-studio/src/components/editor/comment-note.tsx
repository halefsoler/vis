import { useEffect, useRef, useState } from "react";
import { MessageSquare, Trash2 } from "lucide-react";
import type { Comment } from "@workspace/api-client-react";

interface CommentNoteProps {
  comment: Comment;
  scale: number;
  containerRef: React.RefObject<HTMLDivElement | null>;
  /** Move a nota no canvas (coordenadas em % do container). */
  onMove: (x: number, y: number) => void;
  /** Salva o texto editado no próprio card. */
  onBodyChange: (body: string) => void;
  /** Liga ou desliga a nota de um card. */
  onToggleLink: (interactionId: number) => void;
  onDelete: () => void;
}

/** Data e hora em que o comentário foi criado, no formato dd/mm hh:mm. */
function formatStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Nota de comentário fixada no canvas: o texto é editado aqui mesmo e o
 * conector da direita é arrastado até um card para vincular (ou desvincular).
 */
export function CommentNote({
  comment,
  scale,
  containerRef,
  onMove,
  onBodyChange,
  onToggleLink,
  onDelete,
}: CommentNoteProps) {
  const [pos, setPos] = useState({ x: comment.canvasX ?? 0, y: comment.canvasY ?? 0 });
  const [body, setBody] = useState(comment.body);
  const [connecting, setConnecting] = useState(false);
  const dragging = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Nota recém-criada nasce vazia: já entra em modo de escrita.
  useEffect(() => {
    if (comment.body === "") textareaRef.current?.focus();
    // Só na montagem
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lastSynced = useRef({ x: comment.canvasX, y: comment.canvasY });
  if (
    !dragging.current &&
    (lastSynced.current.x !== comment.canvasX || lastSynced.current.y !== comment.canvasY)
  ) {
    lastSynced.current = { x: comment.canvasX, y: comment.canvasY };
    if (comment.canvasX != null && comment.canvasY != null) {
      setPos({ x: comment.canvasX, y: comment.canvasY });
    }
  }

  const startMove = (e: React.PointerEvent) => {
    e.stopPropagation();
    const container = containerRef.current?.getBoundingClientRect();
    if (!container || container.width === 0 || container.height === 0) return;

    dragging.current = true;
    const startX = e.clientX;
    const startY = e.clientY;
    const from = { ...pos };

    const onMoveEvent = (ev: PointerEvent) => {
      const dx = ((ev.clientX - startX) / container.width) * 100;
      const dy = ((ev.clientY - startY) / container.height) * 100;
      setPos({ x: from.x + dx, y: from.y + dy });
    };
    const onUp = () => {
      dragging.current = false;
      document.removeEventListener("pointermove", onMoveEvent);
      document.removeEventListener("pointerup", onUp);
      setPos(current => {
        onMove(current.x, current.y);
        return current;
      });
    };
    document.addEventListener("pointermove", onMoveEvent);
    document.addEventListener("pointerup", onUp);
  };

  /** Mesmo gesto dos cards: arrasta o ponto até a interação para vincular. */
  const startConnect = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setConnecting(true);

    const onUp = (ev: PointerEvent) => {
      document.removeEventListener("pointerup", onUp);
      setConnecting(false);
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const card = el?.closest?.('[data-node="true"]') as HTMLElement | null;
      const id = card?.dataset.interactionId;
      if (id) onToggleLink(Number(id));
    };
    document.addEventListener("pointerup", onUp);
  };

  const linkedCount = comment.interactionIds?.length ?? 0;

  return (
    <div
      data-comment="true"
      className="absolute z-30 w-56 group/comment"
      style={{
        left: `${pos.x}%`,
        top: `${pos.y}%`,
        // A nota não escala com o zoom: o texto continua legível.
        transform: `scale(${1 / scale})`,
        transformOrigin: "0 0",
      }}
      onClick={e => e.stopPropagation()}
    >
      <div
        className={`relative rounded-xl border shadow-xl bg-amber-50 text-neutral-900 ${
          connecting ? "border-primary ring-2 ring-primary/40" : "border-amber-200/60"
        }`}
      >
        <div
          className="flex items-center gap-2 px-3 py-2 bg-amber-100/80 rounded-t-xl cursor-move"
          onPointerDown={startMove}
        >
          <MessageSquare className="w-3.5 h-3.5 shrink-0 text-amber-700" />
          <span className="text-xs font-medium truncate flex-1">{comment.author}</span>
          <span className="text-[11px] font-mono text-neutral-500 shrink-0">
            {formatStamp(comment.createdAt)}
          </span>
        </div>

        <textarea
          ref={textareaRef}
          value={body}
          onChange={e => setBody(e.target.value)}
          onBlur={() => {
            const next = body.trim();
            if (next && next !== comment.body) onBodyChange(next);
          }}
          onPointerDown={e => e.stopPropagation()}
          placeholder="Escreva o comentário..."
          rows={3}
          className="w-full resize-none bg-transparent px-3 py-2 text-sm outline-none placeholder:text-neutral-400 rounded-b-xl"
        />

        {linkedCount > 0 && (
          <span className="absolute -bottom-2 left-3 px-1.5 py-0.5 rounded-full bg-amber-200 text-[10px] text-amber-900">
            {linkedCount} vinculado{linkedCount > 1 ? "s" : ""}
          </span>
        )}

        <button
          type="button"
          onClick={onDelete}
          title="Remover comentário"
          className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-amber-50 border border-amber-200 text-neutral-400 hover:text-red-600 flex items-center justify-center opacity-0 group-hover/comment:opacity-100 transition-opacity"
        >
          <Trash2 className="w-2.5 h-2.5" />
        </button>

        {/* Conector: mesmo gesto e mesma aparência dos cards de interação */}
        <div
          className="absolute top-1/2 -right-2.5 w-5 h-5 -translate-y-1/2 cursor-crosshair opacity-0 group-hover/comment:opacity-100 transition-opacity z-20 flex items-center justify-center"
          onPointerDown={startConnect}
          title="Arraste até um card para vincular"
        >
          <div className="w-2.5 h-2.5 rounded-full bg-amber-500 border-2 border-amber-50 shadow-md" />
        </div>
      </div>
    </div>
  );
}
