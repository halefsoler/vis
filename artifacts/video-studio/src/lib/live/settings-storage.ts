import { DEFAULT_SETTINGS, type LiveSettings } from "./types";

/**
 * Preferências da Live entre sessões: atalhos, forma do rosto, tempo de
 * pressão e dispositivos escolhidos. Ficam no localStorage porque são
 * preferência de quem grava, não dado do projeto.
 */

const STORAGE_KEY = "vis-live-settings";

export function loadSettings(): LiveSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const saved = JSON.parse(raw) as Partial<LiveSettings>;

    // Mesclado com o padrão: um campo novo no código não quebra quem já tem
    // preferências salvas de uma versão anterior.
    const merged: LiveSettings = { ...DEFAULT_SETTINGS, ...saved };

    // Atalhos precisam existir e ter forma válida, senão a gravação fica sem
    // nenhuma troca de layout possível.
    if (!Array.isArray(merged.shortcuts) || merged.shortcuts.length === 0) {
      merged.shortcuts = DEFAULT_SETTINGS.shortcuts;
    }
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: LiveSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Sem localStorage as preferências apenas não sobrevivem ao reload.
  }
}

export function resetSettings(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nada a fazer.
  }
}
