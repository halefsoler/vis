/**
 * Roteiros salvos para reaproveitar entre gravações. Ficam no localStorage:
 * são preferência de quem grava, não dado do projeto.
 */

export interface ScriptTemplate {
  id: string;
  name: string;
  /** Só os textos: o estado de marcado nasce limpo a cada uso. */
  items: string[];
}

const STORAGE_KEY = "vis-live-script-templates";

/**
 * Roteiros de fábrica: aparecem no seletor mesmo antes de o usuário salvar
 * qualquer coisa. O prefixo no id evita colisão com os salvos por ele.
 */
export const BUILT_IN_TEMPLATES: ScriptTemplate[] = [
  {
    id: "builtin:onboarding",
    name: "Onboarding",
    items: ["Welcome", "About", "Next Steps"],
  },
  {
    id: "builtin:how-to",
    name: "How to",
    items: [
      "Welcome",
      "Problem (tell)",
      "Solution (show)",
      "Disclosure (tell)",
      "Next Steps",
    ],
  },
  {
    id: "builtin:hands-on",
    name: "Hands On, Demo",
    items: [
      "Welcome",
      "Context (tell)",
      "Demo (show)",
      "Guidelines (tell)",
      "Next Steps",
    ],
  },
];

export function isBuiltIn(id: string): boolean {
  return id.startsWith("builtin:");
}

/** Só os roteiros que o usuário salvou. */
function loadSaved(): ScriptTemplate[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? (parsed as ScriptTemplate[]) : [];
  } catch {
    return [];
  }
}

/** Os de fábrica primeiro, depois os do usuário. */
export function loadTemplates(): ScriptTemplate[] {
  return [...BUILT_IN_TEMPLATES, ...loadSaved()];
}

function persist(templates: ScriptTemplate[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(templates));
  } catch {
    // Sem localStorage os templates simplesmente não sobrevivem ao reload.
  }
}

/**
 * Cria ou substitui um roteiro do usuário pelo nome. Salvar com o nome de um
 * roteiro de fábrica cria uma cópia dele: os de fábrica não são editáveis.
 */
export function saveTemplate(name: string, items: string[]): ScriptTemplate[] {
  const clean = name.trim();
  if (!clean || items.length === 0) return loadTemplates();

  const saved = loadSaved();
  const existing = saved.find((t) => t.name.toLowerCase() === clean.toLowerCase());
  const next = existing
    ? saved.map((t) => (t.id === existing.id ? { ...t, items } : t))
    : [...saved, { id: crypto.randomUUID(), name: clean, items }];

  persist(next);
  return [...BUILT_IN_TEMPLATES, ...next];
}

export function deleteTemplate(id: string): ScriptTemplate[] {
  if (isBuiltIn(id)) return loadTemplates();
  const next = loadSaved().filter((t) => t.id !== id);
  persist(next);
  return [...BUILT_IN_TEMPLATES, ...next];
}
