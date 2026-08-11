import { useEffect, useRef, useState } from "react";
import { Interaction, Branding, useSubmitLead, useUpdateInteraction, getListInteractionsQueryKey, useListComments, getListCommentsQueryKey } from "@workspace/api-client-react";
import { GripHorizontal, Settings2, Check, Loader2, X, ExternalLink, Plus, Trash2, Zap, Smile, Star, ListChecks, AlignLeft, AlignCenter, Rows3, Columns3, Link as LinkIcon, Type, MousePointer2, ChevronDown, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { STEP_TEMPLATES } from "@/lib/step-templates";
import { FORM_PRESETS, BLANK_FORM_PRESET, FormPreset } from "./form-presets";
import { safeHttpUrl } from "@/lib/safe-url";
import { ScaledContent } from "@/components/scaled-content";
import { cn } from "@/lib/utils";
import { BUTTON_STYLES, DEFAULT_BUTTON_RADIUS, buttonShape } from "@/lib/button-style";

// --- Inline Editable Component ---
function InlineEditableText({ 
  value, 
  placeholder, 
  onChange, 
  onSave,
  className,
  multiline = false,
  isEditable = false
}: { 
  value: string; 
  placeholder: string; 
  onChange?: (v: string) => void;
  onSave?: () => void;
  className?: string;
  multiline?: boolean;
  isEditable?: boolean;
}) {
  if (!isEditable) {
    if (!value) return null;
    const Tag = multiline ? 'div' : 'span';
    return <Tag className={className} style={{ whiteSpace: multiline ? 'pre-wrap' : 'normal' }}>{value}</Tag>;
  }

  const Component = multiline ? 'textarea' : 'input';
  
  return (
    <div className="relative group/inline w-full">
      <Component
        value={value}
        onChange={e => onChange?.(e.target.value)}
        onBlur={onSave}
        onKeyDown={e => {
          if (!multiline && e.key === 'Enter') {
            e.currentTarget.blur();
          }
        }}
        placeholder={placeholder}
        className={cn(
          "w-full bg-transparent border border-transparent hover:border-white/20 focus:border-white/40 focus:bg-white/5 focus:outline-none p-1 -m-1 rounded transition-colors placeholder:text-white/30",
          multiline && "resize-none overflow-hidden",
          className
        )}
        style={{ 
          color: 'inherit', fontFamily: 'inherit', fontSize: 'inherit', 
          fontWeight: 'inherit', lineHeight: 'inherit', letterSpacing: 'inherit', 
          textAlign: 'inherit', textShadow: 'inherit' 
        }}
        rows={multiline ? Math.max(1, value.split('\n').length) : undefined}
        onClick={(e: React.MouseEvent) => e.stopPropagation()}
        onPointerDown={(e: React.PointerEvent) => e.stopPropagation()}
      />
    </div>
  );
}

function ContextualPopover({ children, icon: Icon = Settings2, title }: any) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button 
          className="absolute -top-3 -right-3 w-6 h-6 rounded-full bg-[var(--bg)] border border-white/10 shadow-xl opacity-0 group-hover/ctx:opacity-100 transition-opacity hover:scale-110 z-30 flex items-center justify-center text-white outline-none"
          onClick={e => e.stopPropagation()}
          onPointerDown={e => e.stopPropagation()}
        >
          <Icon className="w-3 h-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent 
        className="w-64 bg-[#18181b] border-white/5 shadow-2xl p-3 space-y-3 z-[100]" 
        align="start"
        onClick={e => e.stopPropagation()}
        onPointerDown={e => e.stopPropagation()}
      >
        {title && <div className="text-xs font-semibold uppercase text-white/50 tracking-wider mb-2">{title}</div>}
        {children}
      </PopoverContent>
    </Popover>
  );
}

interface InteractionNodeProps {
  interaction: Interaction;
  /** Caixa do card no quadro do vídeo (o card do canvas usa a sua própria). */
  previewBox?: { x: number; y: number; w: number; h: number };
  branding?: Branding;
  containerRef: React.RefObject<HTMLDivElement | null>;
  isSelected: boolean;
  onUpdateBox: (
    x: number,
    y: number,
    w: number,
    h: number,
    from?: { x: number; y: number; w: number; h: number },
  ) => void;
  onSelect: () => void;
  onLiveBoxChange?: (id: number, box: { x: number; y: number; w: number; h: number } | null) => void;
  onDragConnectStart?: (e: React.PointerEvent, id: number, side: 'top' | 'right' | 'bottom' | 'left') => void;
  onOpenComments?: () => void;
  onLiveChange?: (id: number, draft: Partial<Interaction> | null) => void;
}

/**
 * Regra dos terços: centra a caixa no quadrante escolhido do quadro do vídeo.
 * `col` e `row` vão de 0 a 2 (esquerda→direita, topo→base).
 */
export function thirdsPosition(
  col: number,
  row: number,
  box: { w: number; h: number },
): { x: number; y: number } {
  const third = 100 / 3;
  const centerX = third * col + third / 2;
  const centerY = third * row + third / 2;
  // O card não pode vazar do quadro: a caixa é grande em relação ao terço.
  const clamp = (v: number, size: number) => Math.max(0, Math.min(100 - size, v));
  return {
    x: clamp(centerX - box.w / 2, box.w),
    y: clamp(centerY - box.h / 2, box.h),
  };
}

/** Cor por seletor nativo ou HEX digitado — os dois editam o mesmo valor. */
function ColorField({
  label,
  value,
  placeholder,
  onChange,
  onCommit,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (hex: string) => void;
  onCommit: (hex: string) => void;
}) {
  const isValidHex = (v: string) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);
  return (
    <div className="space-y-1.5">
      <label className="text-xs text-white/70">{label}</label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={isValidHex(value) ? value : "#7c5cfc"}
          onChange={e => onChange(e.target.value)}
          onBlur={e => onCommit(e.target.value)}
          className="h-8 w-10 shrink-0 rounded-md border border-white/10 bg-black/20 p-1"
          aria-label={`${label} — seletor de cores`}
        />
        <Input
          value={value}
          placeholder={placeholder || "#RRGGBB"}
          onChange={e => onChange(e.target.value)}
          onBlur={e => {
            const v = e.target.value.trim();
            // HEX inválido volta a "sem cor" em vez de gravar lixo
            onCommit(isValidHex(v) ? v : "");
          }}
          className="h-8 text-sm font-mono"
          aria-label={`${label} — código HEX`}
        />
      </div>
    </div>
  );
}

/** Grade 3x3 clicável: posiciona a interação no quadrante escolhido. */
function ThirdsPicker({
  box,
  onPick,
}: {
  box: { x: number; y: number; w: number; h: number };
  onPick: (x: number, y: number) => void;
}) {
  const current = (() => {
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const third = 100 / 3;
    return {
      col: Math.min(2, Math.max(0, Math.floor(cx / third))),
      row: Math.min(2, Math.max(0, Math.floor(cy / third))),
    };
  })();

  return (
    <div className="grid grid-cols-3 gap-0.5 aspect-video w-full rounded-md overflow-hidden border border-white/10 bg-black/30">
      {Array.from({ length: 9 }, (_, i) => {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const isCurrent = current.col === col && current.row === row;
        return (
          <button
            key={i}
            type="button"
            aria-label={`Posicionar no quadrante ${row + 1},${col + 1}`}
            onClick={() => {
              const next = thirdsPosition(col, row, box);
              onPick(next.x, next.y);
            }}
            className={`transition-colors ${
              isCurrent
                ? 'bg-[var(--primary)]/60 hover:bg-[var(--primary)]/70'
                : 'bg-white/5 hover:bg-white/20'
            }`}
          />
        );
      })}
    </div>
  );
}

function formatTime(sec: number) {
  if (!sec || isNaN(sec)) return "00:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export function InteractionNode({ interaction, previewBox, branding, containerRef, isSelected, onUpdateBox, onSelect, onDragConnectStart, onLiveBoxChange, onOpenComments, onLiveChange }: InteractionNodeProps) {
  const [pos, setPos] = useState({ x: interaction.x, y: interaction.y, w: interaction.width, h: interaction.height });
  const update = useUpdateInteraction();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [localConfig, setLocalConfig] = useState(interaction.config);
  const lastSavedConfig = useRef(interaction.config);
  
  const [localAction, setLocalAction] = useState(interaction.action || 'pause');
  const [localBlurDuration, setLocalBlurDuration] = useState(interaction.blurDurationSec || 5);

  const { data: comments = [] } = useListComments(interaction.videoId, { query: { queryKey: getListCommentsQueryKey(interaction.videoId) } });
  const nodeCommentsCount = comments.filter(c => c.interactionIds?.includes(interaction.id)).length;

  // Sync config from server
  useEffect(() => {
    if (JSON.stringify(interaction.config) !== JSON.stringify(lastSavedConfig.current)) {
      setLocalConfig(interaction.config);
      lastSavedConfig.current = interaction.config;
    }
  }, [interaction.config]);

  // Sync action from server
  useEffect(() => {
    setLocalAction(interaction.action || 'pause');
    setLocalBlurDuration(interaction.blurDurationSec || 5);
  }, [interaction.action, interaction.blurDurationSec]);

  // Sync state when interaction box changes from outside, but not while dragging
  const isDragging = useRef(false);
  useEffect(() => {
    if (!isDragging.current) {
      setPos({ x: interaction.x, y: interaction.y, w: interaction.width, h: interaction.height });
    }
  }, [interaction.x, interaction.y, interaction.width, interaction.height, interaction.id]);

  const saveChanges = async (newConfig?: any, newAction?: any, newBlurDuration?: any) => {
    const cfgToSave = newConfig ?? localConfig;
    const actionToSave = newAction ?? localAction;
    const blurDurationToSave = newBlurDuration ?? localBlurDuration;
    
    lastSavedConfig.current = cfgToSave;
    try {
      await update.mutateAsync({
        id: interaction.id,
        data: { 
          config: cfgToSave, 
          action: actionToSave, 
          blurDurationSec: actionToSave === 'blur' ? blurDurationToSave : null 
        }
      });
      await queryClient.invalidateQueries({ queryKey: getListInteractionsQueryKey(interaction.videoId) });
      // Limpa o draft ao concluir o salvamento para não mascarar atualizações do servidor
      onLiveChange?.(interaction.id, null);
    } catch (e) {
      console.error(e);
      toast({ variant: "destructive", description: "Erro ao salvar alterações." });
    }
  };

  const handleConfigChange = (updater: (prev: any) => any) => {
    const next = updater(localConfig);
    setLocalConfig(next);
    onLiveChange?.(interaction.id, { config: next, action: localAction as any, blurDurationSec: localBlurDuration });
  };

  const applyPreset = async (preset: FormPreset) => {
    try {
      const cfg = preset.buildConfig();
      setLocalConfig(cfg);
      await saveChanges(cfg);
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
    // Normaliza só o tamanho: a posição no canvas é livre, sem limite de área.
    const startW = Math.max(10, Math.min(100, pos.w));
    const startH = Math.max(10, Math.min(100, pos.h));
    const startPosX = pos.x;
    const startPosY = pos.y;

    const onPointerMove = (e: PointerEvent) => {
      const dx = ((e.clientX - startX) / container.width) * 100;
      const dy = ((e.clientY - startY) / container.height) * 100;

      if (type === 'move') {
        // Sem clamp: o canvas é infinito e a posição aqui não é a do preview.
        const next = {
          x: startPosX + dx,
          y: startPosY + dy,
          w: startW,
          h: startH,
        };
        setPos(next);
        onLiveBoxChange?.(interaction.id, next);
      } else {
        const next = {
          x: startPosX,
          y: startPosY,
          w: Math.max(10, Math.min(100, startW + dx)),
          h: Math.max(10, Math.min(100, startH + dy)),
        };
        setPos(next);
        onLiveBoxChange?.(interaction.id, next);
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
        // A caixa inicial vai junto: é ela que o desfazer restaura, e lê-la do
        // cache depois do salvamento daria um estado atrasado.
        onUpdateBox(current.x, current.y, current.w, current.h, {
          x: startPosX, y: startPosY, w: startW, h: startH,
        });
        return current;
      });
    };

    const onPointerCancel = () => cleanup();

    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", onPointerCancel);
  };

  const cssVars = {
    "--primary": localConfig.accentColor || branding?.primaryColor || "#10b981",
    "--bg": localConfig.backgroundColor || branding?.backgroundColor || "#1c1c1c",
    "--text": localConfig.textColor || branding?.textColor || "#ffffff",
    "--radius": `${localConfig.borderRadius ?? branding?.borderRadius ?? 8}px`,
  } as React.CSSProperties;

  const getIcon = () => {
    switch(interaction.kind) {
      case 'lead_form': return <Type className="w-3.5 h-3.5" />;
      case 'quiz': return <Zap className="w-3.5 h-3.5" />;
      case 'react': return <Smile className="w-3.5 h-3.5" />;
      case 'score': return <Star className="w-3.5 h-3.5" />;
      case 'guideline': return <ListChecks className="w-3.5 h-3.5" />;
      case 'button': return <LinkIcon className="w-3.5 h-3.5" />;
      default: return <MousePointer2 className="w-3.5 h-3.5" />;
    }
  };

  const getLabel = () => {
    switch(interaction.kind) {
      case 'lead_form': return "Formulário";
      case 'quiz': return "Quiz";
      case 'react': return "React";
      case 'score': return "Score";
      case 'guideline': return "Guideline";
      case 'button': return "Botão";
      default: return "Interação";
    }
  };

  const hasRequiredFields = interaction.kind === 'quiz' || (interaction.kind === 'lead_form' && (localConfig.fields || []).some((f: any) => f.required));
  const cardOpacity = localConfig.opacity ?? 100;
  const buttonRadius = localConfig.buttonRadius ?? (localConfig.buttonStyle === 'square' ? 0 : DEFAULT_BUTTON_RADIUS);

  return (
    <div
      data-node="true"
      data-interaction-id={interaction.id}
      className={`absolute flex flex-col group overflow-visible transition-opacity duration-300 ${isSelected ? 'opacity-100 z-20' : 'opacity-60 hover:opacity-80 z-10'}`}
      style={{
        left: `${pos.x}%`,
        top: `${pos.y}%`,
        width: `${pos.w}%`,
        height: `${pos.h}%`,
        ...cssVars
      }}
      onClick={(e) => { e.stopPropagation(); onSelect(); }}
    >
      {/* Small Label Above */}
      <div className="absolute -top-9 left-0 flex items-center gap-2 px-2.5 py-1.5 rounded-full bg-white/10 backdrop-blur border border-white/10 shadow-xl whitespace-nowrap">
        <div className="text-white/70">{getIcon()}</div>
        {interaction.kind === 'lead_form' ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="text-xs font-medium text-white/90 hover:text-white flex items-center gap-1 cursor-pointer outline-none"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                {getLabel()}
                <ChevronDown className="w-3 h-3 text-white/50" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-60 bg-[#18181b] border-white/5 text-white shadow-2xl p-2 rounded-xl">
              <div className="px-2 py-1.5 text-xs text-muted-foreground uppercase tracking-widest font-semibold mb-1">Trocar modelo</div>
              {FORM_PRESETS.map(p => (
                <DropdownMenuItem key={p.key} onClick={() => applyPreset(p)} className="flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer hover:bg-white/5 focus:bg-white/5">
                  <div className="bg-white/5 p-1.5 rounded-md"><p.icon className="w-4 h-4 text-white/70" /></div>
                  <span className="text-sm">{p.label}</span>
                </DropdownMenuItem>
              ))}
              <div className="h-px bg-white/5 my-1.5" />
              <DropdownMenuItem onClick={() => applyPreset(BLANK_FORM_PRESET)} className="flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer hover:bg-white/5 focus:bg-white/5">
                <div className="bg-white/5 p-1.5 rounded-md"><Type className="w-4 h-4 text-white/70" /></div>
                <span className="text-sm">Personalizado</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <span className="text-xs font-medium text-white/90">{getLabel()}</span>
        )}
        <div className="w-px h-3 bg-white/20 mx-0.5" />
        <span className="text-xs font-mono text-white/50">{formatTime(interaction.timeSec)}</span>

        {nodeCommentsCount > 0 && (
          <>
            <div className="w-px h-3 bg-white/20 mx-0.5" />
            <button 
              className="flex items-center gap-1 text-xs text-[var(--primary)] hover:text-white transition-colors cursor-pointer"
              onClick={(e) => { e.stopPropagation(); onOpenComments?.(); }}
              title={`${nodeCommentsCount} comentários`}
            >
              <MessageSquare className="w-3 h-3 fill-current opacity-80" />
              <span className="font-semibold">{nodeCommentsCount}</span>
            </button>
          </>
        )}
      </div>

      <div 
        className="w-full h-full bg-[var(--bg)] border flex flex-col relative overflow-hidden transition-all duration-300 shadow-2xl"
        style={{
          borderRadius: 'var(--radius)',
          borderColor: isSelected ? 'var(--primary)' : 'rgba(255,255,255,0.1)',
          boxShadow: isSelected ? `0 0 0 1px var(--primary), 0 10px 40px -10px rgba(0,0,0,0.5)` : '0 10px 40px -10px rgba(0,0,0,0.5)',
        }}
      >
        {/* Top Handle */}
        <div 
          className={`h-6 w-full cursor-move flex items-center justify-center bg-white/5 transition-opacity rounded-t-[calc(var(--radius)-1px)] shrink-0 ${isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
          onPointerDown={(e) => handlePointerDown(e, 'move')}
        >
          <GripHorizontal className="w-4 h-4 text-white/50" />
        </div>

        {/* Content */}
        <div
          className="flex-1 overflow-hidden relative"
          style={{ color: 'var(--text)', textAlign: localConfig.textAlign ?? 'left' }}
        >
          <ScaledContent>
            {interaction.kind === 'quiz' ? (
              <QuizPreview config={localConfig} onChange={handleConfigChange} onSave={() => saveChanges()} isEditable={isSelected} interaction={interaction} />
            ) : interaction.kind === 'react' ? (
              <ReactPreview config={localConfig} onChange={handleConfigChange} onSave={() => saveChanges()} isEditable={isSelected} />
            ) : interaction.kind === 'score' ? (
              <ScorePreview config={localConfig} onChange={handleConfigChange} onSave={() => saveChanges()} isEditable={isSelected} />
            ) : interaction.kind === 'guideline' ? (
              <GuidelinePreview config={localConfig} onChange={handleConfigChange} onSave={() => saveChanges()} isEditable={isSelected} />
            ) : interaction.kind === 'button' ? (
              <ButtonPreview config={localConfig} onChange={handleConfigChange} onSave={() => saveChanges()} isEditable={isSelected} interaction={interaction} />
            ) : (
              <LeadFormPreview config={localConfig} onChange={handleConfigChange} onSave={() => saveChanges()} isEditable={isSelected} interaction={interaction} />
            )}
          </ScaledContent>
        </div>

        {/* Filters Popover */}
        {isSelected && (
          <Popover>
            <PopoverTrigger asChild>
              <Button 
                variant="secondary" 
                size="icon" 
                className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-[var(--bg)] border border-white/10 shadow-xl opacity-0 group-hover:opacity-100 transition-opacity hover:scale-110 z-30"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <Settings2 className="w-4 h-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent 
              className="w-72 bg-[#18181b] border-white/5 shadow-2xl p-4 z-50 flex flex-col gap-4 text-white" 
              align="start"
              onClick={e => e.stopPropagation()}
              onPointerDown={e => e.stopPropagation()}
            >
              <h4 className="font-semibold text-sm flex items-center gap-2 border-b border-white/10 pb-2">
                <Settings2 className="w-4 h-4 opacity-70" /> Filtros e Configuração
              </h4>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs text-white/70">Alinhamento do texto</label>
                  <div className="flex gap-1.5">
                    {([
                      { value: 'left', label: 'Esquerda', icon: AlignLeft },
                      { value: 'center', label: 'Centro', icon: AlignCenter },
                    ] as const).map(({ value, label, icon: Icon }) => {
                      const active = (localConfig.textAlign ?? 'left') === value;
                      return (
                        <Button
                          key={value}
                          size="sm"
                          variant={active ? 'secondary' : 'ghost'}
                          className="flex-1 h-8 gap-1.5 text-xs"
                          onClick={() => {
                            const next = { ...localConfig, textAlign: value };
                            handleConfigChange(() => next);
                            saveChanges(next);
                          }}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          {label}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-white/70">Disposição dos botões</label>
                  <div className="flex gap-1.5">
                    {([
                      { value: 'stack', label: 'Empilhados', icon: Rows3 },
                      { value: 'inline', label: 'Lado a lado', icon: Columns3 },
                    ] as const).map(({ value, label, icon: Icon }) => {
                      const active = (localConfig.buttonLayout ?? 'stack') === value;
                      return (
                        <Button
                          key={value}
                          size="sm"
                          variant={active ? 'secondary' : 'ghost'}
                          className="flex-1 h-8 gap-1.5 text-xs"
                          onClick={() => {
                            const next = { ...localConfig, buttonLayout: value };
                            handleConfigChange(() => next);
                            saveChanges(next);
                          }}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          {label}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-white/70">Ação durante exibição</label>
                  <Select 
                    value={localAction} 
                    onValueChange={(val: any) => {
                      setLocalAction(val);
                      saveChanges(localConfig, val, localBlurDuration);
                    }}
                  >
                    <SelectTrigger className="w-full bg-black/20 border-white/10 text-sm h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pause">Pausar (responder)</SelectItem>
                      <SelectItem value="pause_blur">Pausar + blur no vídeo</SelectItem>
                      <SelectItem value="blur">Blur (sem pausar)</SelectItem>
                      <SelectItem value="skip" disabled={hasRequiredFields}>
                        {hasRequiredFields ? "Pular (Indisponível: há campos obrigatórios)" : "Ativar botão pular"}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {localAction === 'blur' && (
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/70">Duração do Blur (seg)</label>
                    <Input
                      type="number"
                      min={1}
                      value={localBlurDuration}
                      onChange={(e) => setLocalBlurDuration(parseInt(e.target.value) || 5)}
                      onBlur={() => saveChanges()}
                      className="bg-black/20 border-white/10 text-sm h-8"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/70">Animação de Entrada</label>
                    <Select 
                      value={localConfig.animationIn || 'pop'} 
                      onValueChange={(val: any) => {
                        handleConfigChange(c => ({...c, animationIn: val}));
                        saveChanges({...localConfig, animationIn: val});
                      }}
                    >
                      <SelectTrigger className="w-full bg-black/20 border-white/10 text-sm h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pop">Pop-up</SelectItem>
                        <SelectItem value="slide">Deslizar</SelectItem>
                        <SelectItem value="fade">Fade</SelectItem>
                        <SelectItem value="none">Nenhuma</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/70">Animação de Saída</label>
                    <Select 
                      value={localConfig.animationOut || 'fade'} 
                      onValueChange={(val: any) => {
                        handleConfigChange(c => ({...c, animationOut: val}));
                        saveChanges({...localConfig, animationOut: val});
                      }}
                    >
                      <SelectTrigger className="w-full bg-black/20 border-white/10 text-sm h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pop">Pop-up</SelectItem>
                        <SelectItem value="slide">Deslizar</SelectItem>
                        <SelectItem value="fade">Fade</SelectItem>
                        <SelectItem value="none">Nenhuma</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-white/10">
                  <label className="text-xs text-white/70">Posição no Vídeo (regra dos terços)</label>
                  <ThirdsPicker
                    box={previewBox ?? { x: interaction.x, y: interaction.y, w: interaction.width, h: interaction.height }}
                    onPick={async (x, y) => {
                      try {
                        await update.mutateAsync({ id: interaction.id, data: { x, y } });
                        await queryClient.invalidateQueries({ queryKey: getListInteractionsQueryKey(interaction.videoId) });
                      } catch (e) {
                        console.error(e);
                        toast({ variant: "destructive", description: "Erro ao posicionar a interação." });
                      }
                    }}
                  />
                  <p className="text-[11px] text-white/40">
                    Move o card no quadro do vídeo, não no canvas.
                  </p>
                </div>

                {interaction.kind === 'button' && (
                  <div className="space-y-2.5 pt-2 border-t border-white/10">
                    <label className="text-xs text-white/70">Estilo do Botão</label>
                    <Select
                      value={localConfig.buttonStyle === 'text' ? 'text' : 'rounded'}
                      onValueChange={(val: any) => {
                        handleConfigChange(c => ({...c, buttonStyle: val}));
                        saveChanges({...localConfig, buttonStyle: val});
                      }}
                    >
                      <SelectTrigger className="w-full bg-black/20 border-white/10 text-sm h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {BUTTON_STYLES.map(s => (
                          <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {/* Arredondamento só existe quando há caixa de botão */}
                    {localConfig.buttonStyle !== 'text' && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs text-white/70">Arredondamento</label>
                          <span className="text-xs text-white/50">{buttonRadius}%</span>
                        </div>
                        <Slider
                          value={[buttonRadius]}
                          min={0}
                          max={100}
                          step={5}
                          onValueChange={(vals) => handleConfigChange(c => ({...c, buttonRadius: vals[0]}))}
                          onValueCommit={(vals) => saveChanges({...localConfig, buttonRadius: vals[0]})}
                          className="w-full"
                        />
                        <div className="flex justify-between text-[11px] text-white/40">
                          <span>Quadrado</span>
                          <span>Arredondado</span>
                        </div>
                      </div>
                    )}

                    <ColorField
                      label={localConfig.buttonStyle === 'text' ? 'Cor do texto' : 'Cor do botão'}
                      value={localConfig.buttonColor || ''}
                      placeholder="cor da marca"
                      onChange={(hex) => handleConfigChange(c => ({...c, buttonColor: hex}))}
                      onCommit={(hex) => saveChanges({...localConfig, buttonColor: hex})}
                    />

                    {localConfig.buttonStyle !== 'text' && (
                      <ColorField
                        label="Cor do rótulo"
                        value={localConfig.buttonTextColor || '#ffffff'}
                        onChange={(hex) => handleConfigChange(c => ({...c, buttonTextColor: hex}))}
                        onCommit={(hex) => saveChanges({...localConfig, buttonTextColor: hex})}
                      />
                    )}
                  </div>
                )}

                <div className="space-y-2 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <label className="text-xs text-white/70">Opacidade do Cartão</label>
                    <span className="text-xs text-white/50">{cardOpacity}%</span>
                  </div>
                  <Slider
                    value={[cardOpacity]}
                    min={0}
                    max={100}
                    step={5}
                    onValueChange={(vals) => handleConfigChange(c => ({...c, opacity: vals[0]}))}
                    onValueCommit={(vals) => saveChanges({...localConfig, opacity: vals[0]})}
                    className="w-full"
                  />
                </div>

              </div>
            </PopoverContent>
          </Popover>
        )}

        {/* Resize Handle — sempre disponível ao passar o mouse */}
        <div 
          className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize opacity-0 group-hover:opacity-100 transition-opacity z-10"
          onPointerDown={(e) => handlePointerDown(e, 'resize-br')}
        >
          <svg viewBox="0 0 10 10" className="w-full h-full text-white/50 p-0.5">
            <path d="M 8 10 L 10 8 L 10 10 Z M 4 10 L 10 4 L 10 6 L 6 10 Z M 0 10 L 10 0 L 10 2 L 2 10 Z" fill="currentColor"/>
          </svg>
        </div>

        {/* Âncoras de conexão nas quatro bordas. Sair pelo lado que aponta
            para o destino evita que a linha atravesse o próprio card. */}
        {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
          <div
            key={side}
            data-connect-side={side}
            className={`absolute w-5 h-5 cursor-crosshair opacity-0 group-hover:opacity-100 transition-opacity z-20 flex items-center justify-center pointer-events-auto ${
              side === 'top'
                ? 'left-1/2 -top-2.5 -translate-x-1/2'
                : side === 'bottom'
                  ? 'left-1/2 -bottom-2.5 -translate-x-1/2'
                  : side === 'left'
                    ? 'top-1/2 -left-2.5 -translate-y-1/2'
                    : 'top-1/2 -right-2.5 -translate-y-1/2'
            }`}
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              if (onDragConnectStart) onDragConnectStart(e, interaction.id, side);
            }}
          >
            <div className="w-2.5 h-2.5 rounded-full bg-white border-2 border-[var(--bg)] shadow-md" />
          </div>
        ))}
      </div>
    </div>
  );
}

// --- Previews with WYSIWYG support ---

export function LeadFormPreview({ config, onChange, onSave, isEditable, interaction }: any) {
  const [formData, setFormData] = useState<Record<string, string>>({});
  const submit = useSubmitLead();
  const [submitted, setSubmitted] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isEditable) return; // Prevent submit in editor
    try {
      const payload: Record<string, string> = {};
      (config.fields || []).forEach((f: any, i: number) => {
        const fk = f.id ?? f.label ?? `campo-${i}`;
        let key = f.label || `Campo ${i + 1}`;
        let n = 2;
        while (key in payload) key = `${f.label} (${n++})`;
        payload[key] = formData[fk] || '';
      });
      await submit.mutateAsync({
        id: interaction.id,
        data: { data: payload }
      });
      setSubmitted(true);
    } catch (e) {
      console.error(e);
    }
  };

  if (submitted) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-6 text-center animate-in fade-in zoom-in duration-500">
        <div className="w-12 h-12 rounded-full mb-4 flex items-center justify-center" style={{ backgroundColor: 'var(--primary)', color: '#fff' }}>
          <Check className="w-6 h-6" />
        </div>
        <h3 className="text-xl font-medium mb-2">{config.successMessage || "Sucesso!"}</h3>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col p-6 overflow-y-auto no-scrollbar" data-node-scroll="true">
      <div className="mb-2 relative group/ctx">
        <h2 className="text-2xl font-semibold leading-tight">
          <InlineEditableText
            isEditable={isEditable}
            value={config.headline || ""}
            placeholder="Título do formulário"
            onChange={v => onChange?.((c: any) => ({ ...c, headline: v }))}
            onSave={onSave}
          />
        </h2>
        {isEditable && (
          <ContextualPopover title="Mensagem de Sucesso">
            <Input 
              value={config.successMessage || ""} 
              onChange={e => onChange?.((c: any) => ({ ...c, successMessage: e.target.value }))}
              onBlur={onSave}
              placeholder="Obrigado!" 
              className="h-8 text-sm"
            />
          </ContextualPopover>
        )}
      </div>

      <div className="mb-6 opacity-80 text-sm">
        <InlineEditableText
          isEditable={isEditable}
          multiline
          value={config.subtext || ""}
          placeholder="Subtítulo ou instrução"
          onChange={v => onChange?.((c: any) => ({ ...c, subtext: v }))}
          onSave={onSave}
        />
      </div>

      <form onSubmit={onSubmit} className="space-y-4 relative">
        {(config.fields || []).map((f: any, i: number) => {
          const fk = f.id ?? f.label ?? `campo-${i}`;
          return (
          <div key={fk} className="space-y-1.5 relative group/ctx">
            <label className="text-sm font-medium opacity-90 flex items-center gap-1">
              <InlineEditableText
                isEditable={isEditable}
                value={f.label || ""}
                placeholder={`Campo ${i + 1}`}
                onChange={v => onChange?.((c: any) => {
                  const arr = [...(c.fields || [])];
                  arr[i] = { ...arr[i], label: v };
                  return { ...c, fields: arr };
                })}
                onSave={onSave}
              />
              {f.required && <span className="text-red-400">*</span>}
            </label>
            
            {f.fieldType === 'textarea' ? (
              <Textarea 
                readOnly
                placeholder={f.placeholder}
                className="bg-white/5 border-white/10 focus-visible:ring-[var(--primary)] resize-none min-h-[80px] pointer-events-none"
                style={{ color: 'var(--text)' }}
                value={formData[fk] || ''}
              />
            ) : f.fieldType === 'quantity' ? (
              <div className="flex items-center pointer-events-none">
                <Button type="button" variant="outline" size="icon" className="rounded-r-none border-white/10 bg-white/5 h-9 w-9 shrink-0">-</Button>
                <Input readOnly placeholder={f.placeholder || "0"} className="bg-white/5 border-white/10 rounded-none text-center h-9" value={formData[fk] || ''} />
                <Button type="button" variant="outline" size="icon" className="rounded-l-none border-white/10 bg-white/5 h-9 w-9 shrink-0">+</Button>
              </div>
            ) : (
              <Input 
                readOnly
                placeholder={f.placeholder}
                className={`bg-white/5 border-white/10 focus-visible:ring-[var(--primary)] pointer-events-none ${f.fieldType === 'date' ? 'color-scheme-dark' : ''}`}
                style={{ color: 'var(--text)' }}
                value={formData[fk] || ''}
              />
            )}

            {isEditable && (
              <ContextualPopover title="Configurar Campo">
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs text-white/70">Placeholder</label>
                    <Input 
                      value={f.placeholder || ""} 
                      onChange={e => onChange?.((c: any) => {
                        const arr = [...(c.fields || [])];
                        arr[i] = { ...arr[i], placeholder: e.target.value };
                        return { ...c, fields: arr };
                      })}
                      onBlur={onSave}
                      className="h-8 text-sm bg-black/20"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-white/70">Tipo</label>
                    <Select 
                      value={f.fieldType} 
                      onValueChange={(val) => {
                        onChange?.((c: any) => {
                          const arr = [...(c.fields || [])];
                          arr[i] = { ...arr[i], fieldType: val };
                          return { ...c, fields: arr };
                        });
                        onSave?.();
                      }}
                    >
                      <SelectTrigger className="w-full bg-black/20 border-white/10 text-sm h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="text">Texto Curto</SelectItem>
                        <SelectItem value="textarea">Texto Longo</SelectItem>
                        <SelectItem value="number">Número</SelectItem>
                        <SelectItem value="quantity">Quantidade</SelectItem>
                        <SelectItem value="date">Data</SelectItem>
                        <SelectItem value="email">E-mail</SelectItem>
                        <SelectItem value="phone">Telefone</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <label className="flex items-center gap-2 text-xs">
                    <input 
                      type="checkbox" 
                      checked={f.required}
                      onChange={e => {
                        onChange?.((c: any) => {
                          const arr = [...(c.fields || [])];
                          arr[i] = { ...arr[i], required: e.target.checked };
                          return { ...c, fields: arr };
                        });
                        onSave?.();
                      }}
                      className="accent-[var(--primary)]"
                    />
                    Campo obrigatório
                  </label>
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    className="w-full text-red-400 hover:text-red-300 hover:bg-red-400/10 h-8 text-xs"
                    onClick={() => {
                      onChange?.((c: any) => ({ ...c, fields: (c.fields || []).filter((_: any, j: number) => j !== i) }));
                      onSave?.();
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-1" /> Remover campo
                  </Button>
                </div>
              </ContextualPopover>
            )}
          </div>
        );})}

        {isEditable && (
          <Button 
            type="button" 
            variant="ghost" 
            className="w-full border border-dashed border-white/20 text-white/50 hover:text-white"
            onClick={() => {
              onChange?.((c: any) => ({ 
                ...c, 
                fields: [...(c.fields || []), { id: crypto.randomUUID(), label: `Campo ${(c.fields || []).length + 1}`, fieldType: 'text', required: false }] 
              }));
              onSave?.();
            }}
          >
            <Plus className="w-4 h-4 mr-2" /> Adicionar campo
          </Button>
        )}

        <div className="relative group/ctx mt-4">
          <Button 
            type="button" 
            className="w-full transition-all pointer-events-none"
            style={{ backgroundColor: 'var(--primary)', color: '#fff', borderRadius: 'calc(var(--radius) - 2px)' }}
          >
            <InlineEditableText
              isEditable={isEditable}
              value={config.buttonLabel || ""}
              placeholder="Enviar"
              onChange={v => onChange?.((c: any) => ({ ...c, buttonLabel: v }))}
              onSave={onSave}
            />
          </Button>
        </div>
      </form>
    </div>
  );
}

/** Reações do react, quando o cartão foi criado sem lista própria. */
const REACT_FALLBACK = ["❤️", "👏", "😄", "😢", "🔥"];
/** Emojis oferecidos na troca rápida, cobrindo reação e escala. */
const EMOJI_CHOICES = ["❤️", "👏", "😄", "😢", "🔥", "⭐", "👍", "🎯", "💡", "🙌"];

/**
 * React no canvas: a fileira de reações, editável no lugar. Clicar num emoji
 * abre a troca; o "+" acrescenta outro e o "x" remove.
 */
export function ReactPreview({ config, onChange, onSave, isEditable }: any) {
  const emojis: string[] = config.emojis?.length ? config.emojis : REACT_FALLBACK;

  const setEmojis = (next: string[]) => {
    onChange?.((c: any) => ({ ...c, emojis: next }));
    onSave?.();
  };

  return (
    <div className="h-full flex flex-col justify-center p-6 overflow-y-auto no-scrollbar" data-node-scroll="true">
      <h2 className="text-xl font-semibold leading-tight mb-4">
        <InlineEditableText
          isEditable={isEditable}
          multiline
          value={config.question || ""}
          placeholder="O que você achou?"
          onChange={(v: string) => onChange?.((c: any) => ({ ...c, question: v }))}
          onSave={onSave}
        />
      </h2>

      <div className="flex items-center justify-center gap-2 flex-wrap">
        {emojis.map((emoji, i) => (
          <div key={i} className="relative group/emoji">
            {isEditable ? (
              <Popover>
                <PopoverTrigger asChild>
                  <button className="text-3xl leading-none p-2 rounded-xl bg-white/5 hover:bg-white/15">
                    {emoji}
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-56 p-2 bg-[#18181b] border-white/5" align="center">
                  <div className="flex flex-wrap gap-1">
                    {EMOJI_CHOICES.map((choice) => (
                      <button
                        key={choice}
                        className="text-2xl p-1.5 rounded hover:bg-white/10"
                        onClick={() => {
                          const next = [...emojis];
                          next[i] = choice;
                          setEmojis(next);
                        }}
                      >
                        {choice}
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            ) : (
              <span className="text-3xl leading-none p-2 rounded-xl bg-white/5 inline-block">{emoji}</span>
            )}
            {isEditable && emojis.length > 1 && (
              <button
                onClick={() => setEmojis(emojis.filter((_, j) => j !== i))}
                className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white text-[10px] opacity-0 group-hover/emoji:opacity-100"
                aria-label="Remover reação"
              >
                ×
              </button>
            )}
          </div>
        ))}
        {isEditable && emojis.length < 8 && (
          <button
            onClick={() => setEmojis([...emojis, "👍"])}
            className="w-11 h-11 rounded-xl border border-dashed border-white/20 text-white/50 hover:text-white"
            aria-label="Adicionar reação"
          >
            +
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Score no canvas: a escala montada por repetição. Quem edita escolhe o emoji
 * e quantas vezes ele se repete; o resto do cartão é consequência disso.
 */
export function ScorePreview({ config, onChange, onSave, isEditable }: any) {
  const emoji = config.scoreEmoji || "⭐";
  const max = Math.min(10, Math.max(2, config.scoreMax ?? 5));

  const patch = (changes: any) => {
    onChange?.((c: any) => ({ ...c, ...changes }));
    onSave?.();
  };

  return (
    <div className="h-full flex flex-col justify-center p-6 overflow-y-auto no-scrollbar" data-node-scroll="true">
      <h2 className="text-xl font-semibold leading-tight mb-4">
        <InlineEditableText
          isEditable={isEditable}
          multiline
          value={config.question || ""}
          placeholder="Como você avalia?"
          onChange={(v: string) => onChange?.((c: any) => ({ ...c, question: v }))}
          onSave={onSave}
        />
      </h2>

      <div className="flex items-center justify-center gap-1">
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className="text-3xl leading-none p-1">
            {emoji}
          </span>
        ))}
      </div>

      {isEditable && (
        <div className="flex items-center justify-center gap-2 mt-4">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="secondary" size="sm" className="gap-1.5 h-8">
                <span className="text-base leading-none">{emoji}</span>
                Emoji
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-56 p-2 bg-[#18181b] border-white/5" align="center">
              <div className="flex flex-wrap gap-1">
                {EMOJI_CHOICES.map((choice) => (
                  <button
                    key={choice}
                    className="text-2xl p-1.5 rounded hover:bg-white/10"
                    onClick={() => patch({ scoreEmoji: choice })}
                  >
                    {choice}
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>

          <div className="flex items-center gap-1">
            <Button
              variant="secondary"
              size="sm"
              className="h-8 w-8 p-0"
              disabled={max <= 2}
              onClick={() => patch({ scoreMax: max - 1 })}
            >
              −
            </Button>
            <span className="text-sm w-6 text-center">{max}</span>
            <Button
              variant="secondary"
              size="sm"
              className="h-8 w-8 p-0"
              disabled={max >= 10}
              onClick={() => patch({ scoreMax: max + 1 })}
            >
              +
            </Button>
          </div>
        </div>
      )}

      {(config.scaleMinLabel || config.scaleMaxLabel || isEditable) && (
        <div className="flex justify-between mt-3 px-1 text-xs opacity-70">
          <InlineEditableText
            isEditable={isEditable}
            value={config.scaleMinLabel || ""}
            placeholder="Ruim"
            onChange={(v: string) => onChange?.((c: any) => ({ ...c, scaleMinLabel: v }))}
            onSave={onSave}
          />
          <InlineEditableText
            isEditable={isEditable}
            value={config.scaleMaxLabel || ""}
            placeholder="Ótimo"
            onChange={(v: string) => onChange?.((c: any) => ({ ...c, scaleMaxLabel: v }))}
            onSave={onSave}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Guideline: o momento de "contar" antes de mostrar. Uma lista de orientações
 * que o espectador lê e confirma — não há resposta a dar, então o card fecha
 * com um botão de seguir em frente em vez de coletar alguma coisa.
 */
export function GuidelinePreview({ config, onChange, onSave, isEditable }: any) {
  const bullets: string[] = config.bullets || [];

  const setBullets = (next: string[]) => {
    onChange?.((c: any) => ({ ...c, bullets: next }));
    onSave?.();
  };

  return (
    <div className="h-full flex flex-col p-6 overflow-y-auto no-scrollbar" data-node-scroll="true">
      <h2 className="text-xl font-semibold leading-tight mb-3">
        <InlineEditableText
          isEditable={isEditable}
          multiline
          value={config.question || ""}
          placeholder="Antes de continuar"
          onChange={(v: string) => onChange?.((c: any) => ({ ...c, question: v }))}
          onSave={onSave}
        />
      </h2>

      {/* Os mesmos modelos do roteiro da Live: quem grava e quem assiste
          seguem a mesma estrutura, vista dos dois lados. */}
      {isEditable && (
        <div className="mb-3">
          <Select
            value=""
            onValueChange={(id) => {
              const template = STEP_TEMPLATES.find((t) => t.id === id);
              if (template) setBullets([...template.steps]);
            }}
          >
            <SelectTrigger className="h-8 text-xs bg-black/20 border-white/10 w-44">
              <SelectValue placeholder="Trocar modelo" />
            </SelectTrigger>
            <SelectContent>
              {STEP_TEMPLATES.map((t) => (
                <SelectItem key={t.id} value={t.id} className="text-xs">
                  {t.name} · {t.steps.length} passos
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <ul className="space-y-2 flex-1">
        {bullets.map((item, i) => (
          <li key={i} className="flex items-start gap-2.5 group/item">
            <span
              className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: 'var(--primary)' }}
            />
            <div className="flex-1 text-sm">
              <InlineEditableText
                isEditable={isEditable}
                value={item}
                placeholder={`Orientação ${i + 1}`}
                onChange={(v: string) => {
                  const next = [...bullets];
                  next[i] = v;
                  onChange?.((c: any) => ({ ...c, bullets: next }));
                }}
                onSave={onSave}
              />
            </div>
            {isEditable && bullets.length > 1 && (
              <button
                onClick={() => setBullets(bullets.filter((_, j) => j !== i))}
                className="opacity-0 group-hover/item:opacity-100 text-white/40 hover:text-red-400 shrink-0"
                aria-label="Remover orientação"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </li>
        ))}
      </ul>

      {isEditable && (
        <button
          onClick={() => setBullets([...bullets, ""])}
          className="mt-2 self-start text-xs flex items-center gap-1.5 text-white/50 hover:text-white"
        >
          <Plus className="w-3.5 h-3.5" />
          Adicionar orientação
        </button>
      )}

      <div className="mt-4">
        <button
          disabled={isEditable}
          className="px-4 py-2 text-sm font-medium"
          style={{
            backgroundColor: 'var(--primary)',
            color: '#fff',
            borderRadius: 'calc(var(--radius) - 2px)',
          }}
        >
          <InlineEditableText
            isEditable={isEditable}
            value={config.buttonLabel || ""}
            placeholder="Entendi"
            onChange={(v: string) => onChange?.((c: any) => ({ ...c, buttonLabel: v }))}
            onSave={onSave}
          />
        </button>
      </div>
    </div>
  );
}

export function QuizPreview({ config, onChange, onSave, isEditable, interaction }: any) {
  const [selected, setSelected] = useState<number | null>(null);
  const answered = selected !== null;
  const isCorrect = answered && selected === (config.correctOption ?? 0);

  return (
    <div className="h-full flex flex-col p-6 overflow-y-auto no-scrollbar" data-node-scroll="true">
      <div className="relative group/ctx mb-4">
        <h2 className="text-xl font-semibold leading-tight">
          <InlineEditableText
            isEditable={isEditable}
            multiline
            value={config.question || ""}
            placeholder="Pergunta do quiz..."
            onChange={v => onChange?.((c: any) => ({ ...c, question: v }))}
            onSave={onSave}
          />
        </h2>
        {isEditable && (
          <ContextualPopover title="Mensagem de Acerto">
            <Input 
              value={config.successMessage || ""} 
              onChange={e => onChange?.((c: any) => ({ ...c, successMessage: e.target.value }))}
              onBlur={onSave}
              placeholder="Resposta certa! 🎉" 
              className="h-8 text-sm"
            />
          </ContextualPopover>
        )}
      </div>

      {/* Empilhadas ou lado a lado, conforme a disposição escolhida no card. */}
      <div
        className={
          (config.buttonLayout ?? 'stack') === 'inline'
            ? "flex flex-wrap gap-2"
            : "space-y-2"
        }
      >
        {(config.options || []).map((opt: string, i: number) => {
          const isThis = selected === i;
          const showCorrect = (answered || isEditable) && i === (config.correctOption ?? 0);
          return (
            <div key={i} className="relative group/ctx">
              <button
                disabled={answered || isEditable}
                onClick={() => setSelected(i)}
                className={`text-left px-4 py-2.5 text-sm transition-colors flex items-center justify-between ${
                  (config.buttonLayout ?? 'stack') === 'inline' ? '' : 'w-full'
                } ${config.buttonStyle === 'text' ? '' : 'border'}`}
                style={{
                  borderRadius: 'calc(var(--radius) - 2px)',
                  // No estilo de texto a opção é só a palavra: sem moldura e
                  // sem fundo, o acerto e o erro aparecem na própria cor.
                  ...(config.buttonStyle === 'text'
                    ? {
                        color: showCorrect ? 'var(--primary)' : isThis ? '#ef4444' : 'var(--text)',
                        padding: '0.25rem 0',
                      }
                    : {
                        borderColor: showCorrect ? 'var(--primary)' : isThis ? '#ef4444' : 'rgba(255,255,255,0.15)',
                        backgroundColor: showCorrect ? 'color-mix(in srgb, var(--primary) 20%, transparent)' : isThis ? 'rgba(239,68,68,0.15)' : 'rgba(255,255,255,0.05)',
                        color: 'var(--text)',
                      }),
                }}
              >
                <div className="flex-1 mr-2 pointer-events-auto">
                  <InlineEditableText
                    isEditable={isEditable}
                    value={opt}
                    placeholder={`Opção ${i + 1}`}
                    onChange={v => onChange?.((c: any) => {
                      const arr = [...(c.options || [])];
                      arr[i] = v;
                      return { ...c, options: arr };
                    })}
                    onSave={onSave}
                  />
                </div>
                {showCorrect && <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--primary)' }} />}
                {isThis && !showCorrect && <X className="w-4 h-4 text-red-400 shrink-0" />}
              </button>

              {isEditable && (
                <ContextualPopover title="Configurar Opção">
                  <div className="space-y-3">
                    <label className="flex items-center gap-2 text-sm cursor-pointer">
                      <input 
                        type="radio" 
                        name={`correct-${interaction?.id || 'new'}`}
                        checked={i === (config.correctOption ?? 0)}
                        onChange={() => {
                          onChange?.((c: any) => ({ ...c, correctOption: i }));
                          onSave?.();
                        }}
                        className="accent-[var(--primary)] w-4 h-4"
                      />
                      Esta é a resposta correta
                    </label>
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      className="w-full text-red-400 hover:text-red-300 hover:bg-red-400/10 h-8 text-xs"
                      disabled={(config.options || []).length <= 2}
                      onClick={() => {
                        onChange?.((c: any) => {
                          const opts = (c.options || []).filter((_: any, j: number) => j !== i);
                          let correct = c.correctOption ?? 0;
                          if (correct === i) correct = 0;
                          else if (correct > i) correct -= 1;
                          return { ...c, options: opts, correctOption: correct };
                        });
                        onSave?.();
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1" /> Remover opção
                    </Button>
                  </div>
                </ContextualPopover>
              )}
            </div>
          );
        })}

        {isEditable && (
          <Button 
            type="button" 
            variant="ghost" 
            className="w-full border border-dashed border-white/20 text-white/50 hover:text-white"
            onClick={() => {
              onChange?.((c: any) => ({ ...c, options: [...(c.options || []), `Opção ${(c.options || []).length + 1}`] }));
              onSave?.();
            }}
          >
            <Plus className="w-4 h-4 mr-2" /> Adicionar opção
          </Button>
        )}
      </div>
      {answered && !isEditable && (
        <p className="text-sm mt-4 font-medium animate-in fade-in" style={{ color: isCorrect ? 'var(--primary)' : '#f87171' }}>
          {isCorrect ? (config.successMessage || "Resposta correta!") : "Resposta incorreta."}
        </p>
      )}
    </div>
  );
}

export function ButtonPreview({ config, onChange, onSave, isEditable, interaction }: any) {
  const url = safeHttpUrl(config.url);
  const shape = buttonShape(config);
  return (
    <div className="h-full flex items-center justify-center p-4">
      <div className="relative group/ctx max-w-full">
        <a
          href={isEditable ? undefined : (url || "#")}
          target={isEditable ? undefined : "_blank"}
          rel="noopener noreferrer"
          onClick={(e) => { if (!url || isEditable) e.preventDefault(); }}
          className={`inline-flex items-center gap-2 font-medium text-sm transition-transform hover:scale-105 max-w-full ${shape.className}`}
          style={shape.style}
        >
          <span className="truncate pointer-events-auto">
            <InlineEditableText
              isEditable={isEditable}
              value={config.buttonLabel || ""}
              placeholder="Saiba mais"
              onChange={v => onChange?.((c: any) => ({ ...c, buttonLabel: v }))}
              onSave={onSave}
            />
          </span>
          <ExternalLink className="w-4 h-4 shrink-0" />
        </a>

        {isEditable && (
          <ContextualPopover title="Link de Destino">
            <Input 
              value={config.url || ""} 
              onChange={e => onChange?.((c: any) => ({ ...c, url: e.target.value }))}
              onBlur={onSave}
              placeholder="https://..." 
              className="h-8 text-sm"
            />
          </ContextualPopover>
        )}
      </div>
    </div>
  );
}
