import { useEffect, useRef, useState } from "react";
import { BookmarkPlus, GripVertical, Plus, Trash2 } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  loadTemplates,
  saveTemplate,
  type ScriptTemplate,
} from "@/lib/live/script-templates";

export interface ScriptItem {
  id: string;
  text: string;
  done: boolean;
}

const STORAGE_KEY = "vis-live-script";

export function loadScript(): ScriptItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? (parsed as ScriptItem[]) : [];
  } catch {
    return [];
  }
}

export function saveScript(items: ScriptItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Sem localStorage o roteiro simplesmente não sobrevive ao reload.
  }
}

interface LiveScriptProps {
  items: ScriptItem[];
  onChange: (items: ScriptItem[]) => void;
  /** Durante a gravação o roteiro vira só leitura, com as caixas ativas. */
  readOnly?: boolean;
  className?: string;
}

/**
 * Roteiro em bullets que o usuário marca conforme avança. Fica no localStorage
 * para poder ser escrito antes e completado depois da gravação.
 */
export function LiveScript({ items, onChange, readOnly, className }: LiveScriptProps) {
  const [draft, setDraft] = useState("");
  const [templates, setTemplates] = useState<ScriptTemplate[]>(() => loadTemplates());
  const [savingName, setSavingName] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => saveScript(items), [items]);

  /** Aplicar um template troca a lista inteira, com tudo desmarcado. */
  const applyTemplate = (id: string) => {
    const template = templates.find((t) => t.id === id);
    if (!template) return;
    onChange(
      template.items.map((text) => ({ id: crypto.randomUUID(), text, done: false })),
    );
  };

  const commitSave = () => {
    const name = (savingName ?? "").trim();
    if (!name) return;
    setTemplates(saveTemplate(name, items.map((i) => i.text)));
    setSavingName(null);
  };

  const add = () => {
    const text = draft.trim();
    if (!text) return;
    onChange([...items, { id: crypto.randomUUID(), text, done: false }]);
    setDraft("");
  };

  const patch = (id: string, changes: Partial<ScriptItem>) =>
    onChange(items.map((i) => (i.id === id ? { ...i, ...changes } : i)));

  const remove = (id: string) => onChange(items.filter((i) => i.id !== id));

  const doneCount = items.filter((i) => i.done).length;

  return (
    <div className={`rounded-lg border border-border p-3 space-y-2 ${className ?? ""}`}>
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-muted-foreground">Roteiro</p>
        {items.length > 0 && (
          <span className="text-[11px] font-mono text-muted-foreground">
            {doneCount}/{items.length}
          </span>
        )}
      </div>

      {!readOnly && (
        <div className="flex items-center gap-1.5">
          <Select value="" onValueChange={applyTemplate}>
            <SelectTrigger className="h-7 text-xs flex-1">
              <SelectValue placeholder="Usar um roteiro pronto" />
            </SelectTrigger>
            <SelectContent>
              {templates.map((template) => (
                <SelectItem key={template.id} value={template.id} className="text-xs">
                  {template.name} ({template.items.length})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2"
            title="Salvar este roteiro como template"
            disabled={items.length === 0}
            onClick={() => setSavingName("")}
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {savingName !== null && (
        <div className="flex items-center gap-1.5">
          <input
            autoFocus
            value={savingName}
            onChange={(e) => setSavingName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitSave();
              if (e.key === "Escape") setSavingName(null);
            }}
            placeholder="Nome do roteiro"
            className="flex-1 h-7 px-2 rounded border border-border bg-transparent text-xs outline-none"
          />
          <Button size="sm" className="h-7 px-2 text-xs" onClick={commitSave}>
            Salvar
          </Button>
        </div>
      )}

      <div ref={listRef} className="space-y-1 max-h-64 overflow-y-auto">
        {items.length === 0 && (
          <p className="text-[11px] text-muted-foreground leading-snug py-1">
            Sem itens. Escreva os tópicos que você quer cobrir e vá marcando durante ou
            depois da gravação.
          </p>
        )}
        {items.map((item) => (
          <div key={item.id} className="group flex items-start gap-2 rounded px-1 py-1 hover:bg-muted/40">
            <Checkbox
              checked={item.done}
              onCheckedChange={(v) => patch(item.id, { done: v === true })}
              className="mt-0.5 shrink-0"
            />
            {readOnly ? (
              <span
                className={`flex-1 text-sm leading-snug ${item.done ? "line-through text-muted-foreground" : ""}`}
              >
                {item.text}
              </span>
            ) : (
              <input
                value={item.text}
                onChange={(e) => patch(item.id, { text: e.target.value })}
                className={`flex-1 bg-transparent text-sm outline-none ${item.done ? "line-through text-muted-foreground" : ""}`}
              />
            )}
            {!readOnly && (
              <button
                type="button"
                onClick={() => remove(item.id)}
                className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-red-500 shrink-0"
                title="Remover item"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>

      {!readOnly && (
        <div className="flex items-center gap-2 pt-1">
          <GripVertical className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            placeholder="Novo tópico e Enter"
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <Button size="sm" variant="ghost" onClick={add} className="h-7 px-2">
            <Plus className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}
    </div>
  );
}
