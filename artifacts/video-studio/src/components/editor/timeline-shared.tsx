import { FormInput, HelpCircle, Image as ImageIcon, Clapperboard, Link2, MousePointerClick, ArrowRightLeft, Smile, Star, ListChecks } from "lucide-react";

export type InteractionKind = 'lead_form' | 'quiz' | 'image' | 'video' | 'button' | 'hotspot' | 'transition' | 'react' | 'score' | 'guideline';

export const getInteractionMeta = (kind: string) => {
  switch (kind) {
    case 'lead_form':
      return { label: 'Formulário', icon: FormInput, color: 'text-emerald-400', bg: 'bg-emerald-400', bgSubtle: 'bg-emerald-400/20' };
    case 'quiz':
      return { label: 'Quiz', icon: HelpCircle, color: 'text-purple-400', bg: 'bg-purple-400', bgSubtle: 'bg-purple-400/20' };
    case 'image':
      return { label: 'Imagem', icon: ImageIcon, color: 'text-blue-400', bg: 'bg-blue-400', bgSubtle: 'bg-blue-400/20' };
    case 'video':
      return { label: 'Vídeo', icon: Clapperboard, color: 'text-rose-400', bg: 'bg-rose-400', bgSubtle: 'bg-rose-400/20' };
    case 'button':
      return { label: 'Botão', icon: Link2, color: 'text-amber-400', bg: 'bg-amber-400', bgSubtle: 'bg-amber-400/20' };
    case 'hotspot':
      return { label: 'Hotspot', icon: MousePointerClick, color: 'text-cyan-400', bg: 'bg-cyan-400', bgSubtle: 'bg-cyan-400/20' };
    case 'transition':
      return { label: 'Transição', icon: ArrowRightLeft, color: 'text-indigo-400', bg: 'bg-indigo-400', bgSubtle: 'bg-indigo-400/20' };
    case 'react':
      return { label: 'React', icon: Smile, color: 'text-pink-400', bg: 'bg-pink-400', bgSubtle: 'bg-pink-400/20' };
    case 'score':
      return { label: 'Score', icon: Star, color: 'text-yellow-400', bg: 'bg-yellow-400', bgSubtle: 'bg-yellow-400/20' };
    case 'guideline':
      return { label: 'Guideline', icon: ListChecks, color: 'text-teal-400', bg: 'bg-teal-400', bgSubtle: 'bg-teal-400/20' };
    default:
      return { label: 'Interação', icon: MousePointerClick, color: 'text-zinc-400', bg: 'bg-zinc-400', bgSubtle: 'bg-zinc-400/20' };
  }
};

export const formatTime = (seconds: number) => {
  if (!seconds || isNaN(seconds)) return "00:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

import { Volume2, Volume1, VolumeX } from "lucide-react";

export function VolumeControl({ volume, muted, onVolumeChange, onToggleMute }: { volume: number; muted: boolean; onVolumeChange: (v: number) => void; onToggleMute: () => void; }) {
  const Icon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  return (
    <div className="flex items-center gap-2 group/vol">
      <button
        onClick={onToggleMute}
        className="text-muted-foreground hover:text-white transition-colors"
        title={muted ? "Ativar som" : "Silenciar"}
      >
        <Icon className="w-4 h-4" />
      </button>
      <input
        type="range"
        min={0}
        max={100}
        value={muted ? 0 : Math.round(volume * 100)}
        onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
        className="w-0 opacity-0 group-hover/vol:w-20 group-hover/vol:opacity-100 focus:w-20 focus:opacity-100 transition-all duration-200 h-1 accent-primary cursor-pointer"
        title="Volume"
      />
    </div>
  );
}
