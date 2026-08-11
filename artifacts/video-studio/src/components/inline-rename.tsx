import { useEffect, useRef, useState } from "react";

/**
 * Título que vira campo de texto com duplo clique.
 *
 * Renomear era coisa de menu escondido. Aqui o próprio nome é o alvo: dois
 * cliques abrem, Enter grava, Esc desiste. Sair do campo também grava, porque
 * clicar fora depois de digitar é gesto de quem terminou, não de quem desistiu.
 */

interface InlineRenameProps {
  value: string;
  onSave: (next: string) => void;
  /** Classes do texto quando não está em edição. */
  className?: string;
  /** Elemento usado para exibir o texto. */
  as?: "h3" | "span" | "p";
}

export function InlineRename({
  value,
  onSave,
  className = "",
  as: Tag = "h3",
}: InlineRenameProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  // Um rename feito em outro lugar não pode ficar preso no rascunho antigo.
  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  useEffect(() => {
    if (!editing) return;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }, [editing]);

  const commit = () => {
    setEditing(false);
    const next = draft.trim();
    // Nome vazio apagaria a única forma de reconhecer o item na lista.
    if (!next || next === value) {
      setDraft(value);
      return;
    }
    onSave(next);
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          // O card inteiro costuma ser um link: sem isto, digitar navega.
          e.stopPropagation();
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            setDraft(value);
            setEditing(false);
          }
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className={`w-full bg-background border border-primary/60 rounded px-1.5 py-0.5 outline-none ${className}`}
      />
    );
  }

  return (
    <Tag
      title="Dois cliques para renomear"
      onDoubleClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setEditing(true);
      }}
      className={className}
    >
      {value}
    </Tag>
  );
}
