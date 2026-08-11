import { useQueryClient } from "@tanstack/react-query";
import { InteractionConfig, useCreateInteraction, getListInteractionsQueryKey, useListFormTemplates, useDeleteFormTemplate, getListFormTemplatesQueryKey } from "@workspace/api-client-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { STEP_TEMPLATES } from "@/lib/step-templates";
import { Plus, Type, Image as ImageIcon, Video as VideoIcon, Link as LinkIcon, Crosshair, Zap, Smile, Star, ListChecks, Bookmark, Trash2, Search } from "lucide-react";
import React, { useState } from "react";
import { FORM_PRESETS, BLANK_FORM_PRESET } from "./form-presets";
import { useConfirm } from "@/components/confirm-dialog";

interface AddInteractionMenuProps {
  videoId: number;
  currentTime: number;
  disabled?: boolean;
  onAdd: (id: number) => void;
  trigger?: React.ReactNode;
  defaultPosition?: { x: number; y: number };
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function normalize(str: string) {
  return str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function AddInteractionMenu({ videoId, currentTime, disabled, onAdd, trigger, defaultPosition, open, onOpenChange }: AddInteractionMenuProps) {
  const create = useCreateInteraction();
  const queryClient = useQueryClient();
  const { data: formTemplates } = useListFormTemplates();
  const deleteTemplate = useDeleteFormTemplate();
  const confirm = useConfirm();
  const [search, setSearch] = useState("");

  const handleDeleteTemplate = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    e.preventDefault();
    const ok = await confirm({
      title: "Remover este modelo?",
      description: "O modelo sai da lista de formulários salvos.",
      confirmLabel: "Remover",
      destructive: true,
      rememberKey: "delete-form-template",
    });
    if (!ok) return;
    await deleteTemplate.mutateAsync({ id });
    queryClient.invalidateQueries({ queryKey: getListFormTemplatesQueryKey() });
  };

  const defaultConfigFor = (kind: string): InteractionConfig => {
    switch (kind) {
      case 'quiz':
        return {
          question: "Qual é a resposta correta?",
          options: ["Opção A", "Opção B", "Opção C"],
          correctOption: 0,
          successMessage: "Resposta correta!",
        };
      case 'react':
        return {
          question: "O que você achou?",
          // Reações soltas, sem ordem: quem responde escolhe o que sentiu, e
          // não existe resposta melhor que outra.
          emojis: ["❤️", "👏", "😄", "😢", "🔥"],
          successMessage: "Obrigado!",
        };
      case 'guideline':
        return {
          question: "Antes de continuar",
          // Orientações que o espectador lê e segue; não há resposta a dar,
          // então o card fecha com um botão de seguir em frente.
          bullets: [
            "Tenha o material em mãos",
            "Siga os passos na ordem",
            "Pause quando precisar",
          ],
          buttonLabel: "Entendi",
        };
      case 'score':
        return {
          question: "Como você avalia?",
          // Um emoji repetido formando a escala, como cinco estrelas. Trocar o
          // emoji e o total muda a escala inteira sem mexer no resto.
          scoreEmoji: "⭐",
          scoreMax: 5,
          scaleMinLabel: "Ruim",
          scaleMaxLabel: "Ótimo",
          successMessage: "Obrigado pela nota!",
        };
      case 'button':
        return {
          buttonLabel: "Saiba mais",
          url: "",
        };
      default:
        return {
          headline: "Cadastre-se",
          subtext: "Deixe seu contato.",
          buttonLabel: "Enviar",
          successMessage: "Obrigado!",
          fields: [{ label: "Email", fieldType: "email" as const, required: true }]
        };
    }
  };

  const handleAdd = async (kind: string, title: string, configOverride?: InteractionConfig) => {
    try {
      const x = defaultPosition?.x ?? (kind === 'button' ? 35 : 10);
      const y = defaultPosition?.y ?? (kind === 'button' ? 75 : 10);

      const res = await create.mutateAsync({
        id: videoId,
        data: {
          kind: kind as any,
          title: title,
          timeSec: currentTime,
          pauseOnShow: true,
          action: 'pause',
          x,
          y,
          width: kind === 'button' ? 30 : 30,
          height: kind === 'button' ? 15 : 40,
          config: configOverride ?? defaultConfigFor(kind)
        }
      });
      queryClient.invalidateQueries({ queryKey: getListInteractionsQueryKey(videoId) });
      onAdd(res.id);
    } catch (e) {
      console.error(e);
    }
  };

  // Flat searchable options with pt-BR keyword aliases
  const searchOptions: { key: string; label: string; sub?: string; icon: any; keywords: string; onPick: () => void }[] = [
    ...FORM_PRESETS.map(p => ({
      key: `preset-${p.key}`,
      label: p.label,
      sub: "Formulário de Lead",
      icon: p.icon,
      keywords: normalize(`${p.label} formulario lead captura cadastro contato ${p.key === 'whatsapp' ? 'whatsapp telefone fone zap' : ''} ${p.key === 'email' ? 'email e-mail newsletter' : ''} ${p.key === 'primary-data' ? 'dados primarios nome email whatsapp completo' : ''}`),
      onPick: () => handleAdd('lead_form', p.title, p.buildConfig()),
    })),
    ...(formTemplates || []).map(tpl => ({
      key: `tpl-${tpl.id}`,
      label: tpl.name,
      sub: "Modelo salvo",
      icon: Bookmark,
      keywords: normalize(`${tpl.name} formulario lead modelo template ${(tpl.config.fields || []).map(f => f.label).join(' ')}`),
      onPick: () => handleAdd('lead_form', tpl.name, {
        ...tpl.config,
        fields: (tpl.config.fields || []).map(f => ({ ...f, id: crypto.randomUUID() })),
      }),
    })),
    {
      key: 'blank-form',
      label: 'Formulário personalizado',
      sub: 'Formulário de Lead',
      icon: BLANK_FORM_PRESET.icon,
      keywords: normalize('formulario personalizado lead captura em branco custom'),
      onPick: () => handleAdd('lead_form', BLANK_FORM_PRESET.title, BLANK_FORM_PRESET.buildConfig()),
    },
    {
      key: 'button',
      label: 'Botão',
      icon: LinkIcon,
      keywords: normalize('botao link url cta clique saiba mais'),
      onPick: () => handleAdd('button', 'Botão'),
    },
    {
      key: 'quiz',
      label: 'Quiz',
      icon: Zap,
      keywords: normalize('quiz pergunta questionario resposta enquete'),
      onPick: () => handleAdd('quiz', 'Quiz'),
    },
    {
      key: 'react',
      label: 'React',
      icon: Smile,
      keywords: normalize('react reacao emoji curtir aplauso sentimento'),
      onPick: () => handleAdd('react', 'React'),
    },
    ...STEP_TEMPLATES.map(t => ({
      key: `guideline-${t.id}`,
      label: `Guideline: ${t.name}`,
      icon: ListChecks,
      keywords: normalize(`guideline orientacao instrucoes passos regras topicos ${t.name} ${t.steps.join(' ')}`),
      onPick: () => handleAdd('guideline', t.name, {
        question: t.name,
        bullets: [...t.steps],
        buttonLabel: 'Entendi',
      }),
    })),
    {
      key: 'score',
      label: 'Score',
      icon: Star,
      keywords: normalize('score nota avaliacao escala estrela satisfacao nps'),
      onPick: () => handleAdd('score', 'Score'),
    },
  ];

  const q = normalize(search.trim());
  const results = q ? searchOptions.filter(o => o.keywords.includes(q) || normalize(o.label).includes(q)) : [];

  const handleOpenChange = (o: boolean) => {
    if (!o) setSearch("");
    onOpenChange?.(o);
  };

  return (
    <DropdownMenu open={open} onOpenChange={open !== undefined ? handleOpenChange : (o) => { if (!o) setSearch(""); }}>
      <DropdownMenuTrigger asChild disabled={disabled}>
        {trigger ? trigger : (
          <Button disabled={disabled} className="rounded-full bg-white/10 hover:bg-white/20 text-white font-normal">
            <Plus className="w-4 h-4 mr-2" /> Adicionar
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 bg-[#18181b] border-white/5 text-white shadow-2xl p-2 rounded-xl">
        <div className="flex items-center gap-2 px-2 py-1.5 mb-1 rounded-lg bg-white/5 border border-white/5 focus-within:border-white/15">
          <Search className="w-4 h-4 text-white/40 shrink-0" />
          <div className="relative flex items-center w-full">
            <input
              autoFocus
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => e.stopPropagation()}
              placeholder="Buscar interações..."
              className="peer bg-transparent outline-none text-sm text-white placeholder:text-transparent w-full py-1 relative z-10"
            />
            <span className="pointer-events-none absolute left-0 text-sm hidden peer-placeholder-shown:block peer-focus:hidden shimmer-text">
              Buscar interações...
            </span>
          </div>
        </div>

        {q ? (
          results.length > 0 ? (
            <>
              <div className="px-2 py-1.5 text-xs text-muted-foreground uppercase tracking-widest font-semibold mb-1">Resultados</div>
              {results.map(r => (
                <DropdownMenuItem key={r.key} onClick={r.onPick} className="flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer hover:bg-white/5 focus:bg-white/5">
                  <div className="bg-white/5 p-1.5 rounded-md"><r.icon className="w-4 h-4 text-white/70" /></div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-sm truncate">{r.label}</span>
                    {r.sub && <span className="text-[11px] text-white/40 truncate">{r.sub}</span>}
                  </div>
                </DropdownMenuItem>
              ))}
            </>
          ) : (
            <div className="px-3 py-4 text-sm text-white/40 text-center">Nada encontrado para "{search}"</div>
          )
        ) : (
        <>
        <div className="px-2 py-1.5 text-xs text-muted-foreground uppercase tracking-widest font-semibold mb-1">Transformar em</div>
        
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className="flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer hover:bg-white/5 focus:bg-white/5 data-[state=open]:bg-white/5">
            <div className="bg-white/5 p-1.5 rounded-md">
              <Type className="w-4 h-4 text-white/70" />
            </div>
            <span className="text-sm">Formulário de Lead</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-60 bg-[#18181b] border-white/5 text-white shadow-2xl p-2 rounded-xl">
            <div className="px-2 py-1.5 text-xs text-muted-foreground uppercase tracking-widest font-semibold mb-1">Mais usados</div>
            {FORM_PRESETS.map(p => (
              <MenuItem key={p.key} icon={p.icon} label={p.label} onClick={() => handleAdd('lead_form', p.title, p.buildConfig())} />
            ))}
            {(formTemplates || []).map(tpl => (
              <DropdownMenuItem
                key={tpl.id}
                onClick={() => handleAdd('lead_form', tpl.name, {
                  ...tpl.config,
                  fields: (tpl.config.fields || []).map(f => ({ ...f, id: crypto.randomUUID() })),
                })}
                className="group flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer hover:bg-white/5 focus:bg-white/5"
              >
                <div className="bg-white/5 p-1.5 rounded-md">
                  <Bookmark className="w-4 h-4 text-white/70" />
                </div>
                <span className="text-sm flex-1 truncate">{tpl.name}</span>
                <button
                  onClick={(e) => handleDeleteTemplate(e, tpl.id)}
                  className="opacity-0 group-hover:opacity-100 text-white/40 hover:text-red-400 transition-opacity shrink-0"
                  title="Remover modelo"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </DropdownMenuItem>
            ))}
            <div className="h-px bg-white/5 my-1.5" />
            <MenuItem icon={BLANK_FORM_PRESET.icon} label={BLANK_FORM_PRESET.label} onClick={() => handleAdd('lead_form', BLANK_FORM_PRESET.title, BLANK_FORM_PRESET.buildConfig())} />
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <MenuItem icon={ImageIcon} label="Imagem (Em breve)" disabled onClick={() => {}} />
        <MenuItem icon={VideoIcon} label="Vídeo (Em breve)" disabled onClick={() => {}} />
        <MenuItem icon={LinkIcon} label="Botão" onClick={() => handleAdd('button', 'Botão')} />
        <MenuItem icon={Crosshair} label="Hotspot (Em breve)" disabled onClick={() => {}} />
        <MenuItem icon={Zap} label="Quiz" onClick={() => handleAdd('quiz', 'Quiz')} />
        <MenuItem icon={Smile} label="React" onClick={() => handleAdd('react', 'React')} />
        <MenuItem icon={Star} label="Score" onClick={() => handleAdd('score', 'Score')} />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className="flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer hover:bg-white/5 focus:bg-white/5 data-[state=open]:bg-white/5">
            <div className="bg-white/5 p-1.5 rounded-md">
              <ListChecks className="w-4 h-4 text-white/70" />
            </div>
            <span className="text-sm">Guideline</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-60 bg-[#18181b] border-white/5 text-white shadow-2xl p-2 rounded-xl">
            <div className="px-2 py-1.5 text-xs text-muted-foreground uppercase tracking-widest font-semibold mb-1">Modelos</div>
            {STEP_TEMPLATES.map(t => (
              <MenuItem
                key={t.id}
                icon={ListChecks}
                label={`${t.name} · ${t.steps.length} passos`}
                onClick={() => handleAdd('guideline', t.name, {
                  question: t.name,
                  bullets: [...t.steps],
                  buttonLabel: 'Entendi',
                })}
              />
            ))}
            <div className="h-px bg-white/5 my-1.5" />
            <MenuItem icon={Plus} label="Em branco" onClick={() => handleAdd('guideline', 'Guideline', { question: 'Antes de continuar', bullets: [''], buttonLabel: 'Entendi' })} />
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        </>
        )}

      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MenuItem({ icon: Icon, label, disabled, onClick }: any) {
  return (
    <DropdownMenuItem 
      disabled={disabled}
      onClick={onClick}
      className={`flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer ${disabled ? 'opacity-50' : 'hover:bg-white/5 focus:bg-white/5'}`}
    >
      <div className="bg-white/5 p-1.5 rounded-md">
        <Icon className="w-4 h-4 text-white/70" />
      </div>
      <span className="text-sm">{label}</span>
    </DropdownMenuItem>
  );
}
