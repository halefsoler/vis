import { useState, useEffect } from "react";
import { Interaction, Branding, useSubmitLead } from "@workspace/api-client-react";
import { Check, Loader2, ExternalLink, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { safeHttpUrl } from "@/lib/safe-url";
import { ScaledContent } from "@/components/scaled-content";
import { buttonShape } from "@/lib/button-style";

interface InteractionOverlayProps {
  interaction: Interaction;
  branding?: Branding;
  currentTime: number;
  isDismissed: boolean;
  onComplete: () => void;
  onDismiss: () => void;
  isMobile?: boolean;
  isTablet?: boolean;
}

/**
 * Public (viewer-facing) renderer for an interaction. No editing affordances.
 * Renders by kind: lead_form (default), quiz, button/hotspot (link).
 */
export function InteractionOverlay({ interaction, branding, currentTime, isDismissed, onComplete, onDismiss, isMobile, isTablet }: InteractionOverlayProps) {
  const [renderVisible, setRenderVisible] = useState(false);
  const [isExiting, setIsExiting] = useState(false);

  const action = interaction.action || (interaction.pauseOnShow ? 'pause' : 'blur');
  const endTime = action === 'blur' ? interaction.timeSec + (interaction.blurDurationSec ?? 5) : (interaction.endTimeSec || interaction.timeSec + 15);
  const isVisibleTime = currentTime >= interaction.timeSec && currentTime <= endTime;
  
  useEffect(() => {
    let t: NodeJS.Timeout;
    if (isVisibleTime && !isDismissed) {
      setRenderVisible(true);
      setIsExiting(false);
    } else if (renderVisible) {
      setIsExiting(true);
      t = setTimeout(() => {
        setRenderVisible(false);
        setIsExiting(false);
      }, 300);
    }
    return () => { if (t) clearTimeout(t); };
  }, [isVisibleTime, isDismissed, renderVisible]);

  if (!renderVisible) return null;

  const config = interaction.config || {};
  const cssVars = {
    "--primary": config.accentColor || branding?.primaryColor || "#10b981",
    "--bg": config.backgroundColor || branding?.backgroundColor || "#1c1c1c",
    "--text": config.textColor || branding?.textColor || "#ffffff",
    "--radius": `${config.borderRadius ?? branding?.borderRadius ?? 8}px`,
  } as React.CSSProperties;

  const hasRequiredFields = interaction.kind === 'quiz' || (interaction.kind === 'lead_form' && (config.fields || []).some((f: any) => f.required));
  const showDismiss = action === 'skip' || !hasRequiredFields;

  let style: React.CSSProperties = {
    left: `${Math.max(0, Math.min(100 - interaction.width, interaction.x))}%`,
    top: `${Math.max(0, Math.min(100 - interaction.height, interaction.y))}%`,
    width: `${interaction.width}%`,
    height: `${interaction.height}%`,
  };

  if (isMobile) {
    style = {
      left: '5%',
      bottom: '5%',
      width: '90%',
      height: '60%',
    };
  } else if (isTablet) {
    const w = Math.max(interaction.width, 55);
    const h = Math.max(interaction.height, 50);
    style = {
      left: `${Math.max(5, Math.min(95 - w, interaction.x))}%`,
      top: `${Math.max(5, Math.min(95 - h, interaction.y))}%`,
      width: `${w}%`,
      height: `${h}%`,
    };
  }

  const isChromeless = interaction.kind === 'button' || interaction.kind === 'hotspot';
  const cardOpacity = config.opacity ?? 100;

  const getAnimClass = () => {
    if (isExiting) {
      switch(config.animationOut || 'fade') {
        case 'pop': return 'animate-out zoom-out-95 duration-300 ease-in-out';
        case 'slide': return 'animate-out slide-out-to-bottom-4 duration-300 ease-in-out';
        case 'none': return '';
        default: return 'animate-out fade-out duration-300 ease-in-out';
      }
    }
    switch(config.animationIn || 'pop') {
      case 'pop': return 'animate-in zoom-in-95 duration-500 ease-out';
      case 'slide': return 'animate-in slide-in-from-bottom-4 duration-500 ease-out';
      case 'none': return '';
      default: return 'animate-in fade-in duration-500 ease-out';
    }
  };

  return (
    <div
      className={`absolute pointer-events-none ${getAnimClass()}`}
      style={{ ...style, fontFamily: config.fontFamily || branding?.fontFamily || undefined, ...cssVars }}
    >
      <div
        className={`absolute inset-0 flex flex-col pointer-events-auto ${isChromeless ? 'overflow-visible' : 'shadow-2xl border border-white/10 overflow-hidden'}`}
        style={isChromeless ? undefined : { borderRadius: "var(--radius)" }}
      >
        {/* Fundo do card: a opacidade fica nesta camada para não apagar o texto. */}
        {!isChromeless && (
          <div
            className="absolute inset-0 pointer-events-none"
            style={{ background: "var(--bg)", opacity: cardOpacity / 100 }}
          />
        )}
        <div className="flex-1 overflow-hidden relative" style={{ color: "var(--text)" }}>
          <ScaledContent>
            <InteractionContent interaction={interaction} onComplete={onComplete} />
          </ScaledContent>
        </div>
      </div>

      {showDismiss && (
        action === 'skip' ? (
          <button
            type="button"
            aria-label="Pular"
            onClick={onDismiss}
            className="absolute z-20 h-11 px-4 rounded-full text-sm font-medium border border-white/20 shadow-xl flex items-center justify-center pointer-events-auto transition-transform hover:scale-105"
            style={{
              right: '8px',
              top: '-16px',
              backgroundColor: branding?.backgroundColor || '#1c1c1c',
              color: branding?.textColor || '#ffffff',
            }}
          >
            Pular
          </button>
        ) : (
          <button
            type="button"
            aria-label="Fechar"
            onClick={onDismiss}
            className="absolute z-20 w-11 h-11 rounded-full bg-black/70 border border-white/20 text-white/80 hover:text-white flex items-center justify-center pointer-events-auto transition-transform hover:scale-105"
            style={{
              right: '-16px',
              top: '-16px',
            }}
          >
            <X className="w-5 h-5" />
          </button>
        )
      )}
    </div>
  );
}

function InteractionContent({ interaction, onComplete }: { interaction: Interaction; onComplete: () => void }) {
  switch (interaction.kind) {
    case "quiz":
      return <QuizView interaction={interaction} onComplete={onComplete} />;
    case "react":
      return <EmojiView interaction={interaction} onComplete={onComplete} mode="react" />;
    case "score":
      return <EmojiView interaction={interaction} onComplete={onComplete} mode="score" />;
    case "button":
    case "hotspot":
      return <LinkButtonView interaction={interaction} onComplete={onComplete} />;
    case "lead_form":
    default:
      return <LeadFormView interaction={interaction} onComplete={onComplete} />;
  }
}

/** Emojis padrão de cada modo, quando a interação foi criada sem lista. */
const DEFAULT_EMOJIS = {
  react: ["👏", "❤️", "😮", "🤔", "🔥"],
  score: ["😞", "😐", "🙂", "😃", "🤩"],
} as const;

/**
 * React e Score compartilham a tela porque o gesto é o mesmo: escolher entre
 * emojis. O que muda é o significado — em react a ordem não quer dizer nada e
 * dá para marcar vários; em score a ordem é a escala e a escolha é única, e é
 * por isso que só ela grava um número.
 */
function EmojiView({
  interaction,
  onComplete,
  mode,
}: {
  interaction: Interaction;
  onComplete: () => void;
  mode: "react" | "score";
}) {
  const { config } = interaction;
  const emojis = config.emojis?.length ? config.emojis : [...DEFAULT_EMOJIS[mode]];
  const multiple = mode === "react" && config.allowMultiple !== false;
  const [picked, setPicked] = useState<number[]>([]);
  const [sent, setSent] = useState(false);
  const submit = useSubmitLead();

  const send = async (indexes: number[]) => {
    setSent(true);
    try {
      await submit.mutateAsync({
        id: interaction.id,
        data: {
          data: {
            question: config.question || interaction.title,
            answer: indexes.map((i) => emojis[i] ?? "").join(" "),
            // A nota é 1 a N seguindo a ordem da escala; em react não existe.
            ...(mode === "score" ? { score: String((indexes[0] ?? 0) + 1) } : {}),
          },
        },
      });
    } catch (err) {
      console.error(err);
    }
    setTimeout(onComplete, 1400);
  };

  const choose = (index: number) => {
    if (sent) return;
    if (!multiple) {
      setPicked([index]);
      void send([index]);
      return;
    }
    // Com várias marcações o envio espera o botão: senão o primeiro clique
    // encerraria a interação antes de a pessoa terminar de escolher.
    setPicked((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index],
    );
  };

  if (sent) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-6 text-center animate-in fade-in zoom-in duration-500">
        <div className="text-4xl mb-3">{picked.map((i) => emojis[i]).join(" ")}</div>
        <p className="text-lg font-medium">{config.successMessage || "Obrigado!"}</p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col justify-center p-6 overflow-y-auto no-scrollbar">
      {config.headline && (
        <h2 className="text-xl font-semibold mb-1 leading-tight">{config.headline}</h2>
      )}
      <p className="text-lg font-medium mb-4">{config.question || interaction.title}</p>

      <div className="flex items-center justify-center gap-2 flex-wrap">
        {emojis.map((emoji, i) => (
          <button
            key={i}
            type="button"
            onClick={() => choose(i)}
            aria-label={`Opção ${i + 1}`}
            aria-pressed={picked.includes(i)}
            className={`text-3xl leading-none p-2.5 rounded-xl transition-transform hover:scale-110 ${
              picked.includes(i) ? "bg-white/20 scale-110" : "bg-white/5"
            }`}
          >
            {emoji}
          </button>
        ))}
      </div>

      {mode === "score" && (config.scaleMinLabel || config.scaleMaxLabel) && (
        <div className="flex justify-between mt-2 px-1 text-xs opacity-70">
          <span>{config.scaleMinLabel}</span>
          <span>{config.scaleMaxLabel}</span>
        </div>
      )}

      {multiple && (
        <button
          type="button"
          disabled={picked.length === 0}
          onClick={() => void send(picked)}
          className="mt-5 mx-auto px-5 py-2 rounded-lg font-medium disabled:opacity-40"
          style={{ backgroundColor: "var(--primary)", color: "#fff" }}
        >
          {config.buttonLabel || "Enviar"}
        </button>
      )}
    </div>
  );
}

function LeadFormView({ interaction, onComplete }: { interaction: Interaction; onComplete: () => void }) {
  const { config } = interaction;
  const [formData, setFormData] = useState<Record<string, string>>({});
  const submit = useSubmitLead();
  const [submitted, setSubmitted] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await submit.mutateAsync({ id: interaction.id, data: { data: formData } });
      setSubmitted(true);
      setTimeout(onComplete, 1800);
    } catch (err) {
      console.error(err);
    }
  };

  if (submitted) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-6 text-center animate-in fade-in zoom-in duration-500">
        <div
          className="w-12 h-12 rounded-full mb-4 flex items-center justify-center"
          style={{ backgroundColor: "var(--primary)", color: "#fff" }}
        >
          <Check className="w-6 h-6" />
        </div>
        <h3 className="text-xl font-medium mb-2">{config.successMessage || "Sucesso!"}</h3>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col p-6 overflow-y-auto no-scrollbar">
      {config.headline && <h2 className="text-2xl font-semibold mb-2 leading-tight">{config.headline}</h2>}
      {config.subtext && <p className="text-sm opacity-80 mb-6">{config.subtext}</p>}

      <form onSubmit={onSubmit} className="space-y-4">
        {(config.fields || []).map((f, i) => (
          <div key={i} className="space-y-1.5">
            <label className="text-sm font-medium opacity-90">{f.label}</label>
            {f.fieldType === "textarea" ? (
              <Textarea
                required={f.required}
                placeholder={f.placeholder}
                className="bg-white/5 border-white/10 focus-visible:ring-[var(--primary)] resize-none text-base min-h-[80px]"
                style={{ color: "var(--text)" }}
                onChange={(e) => setFormData((p) => ({ ...p, [f.label]: e.target.value }))}
              />
            ) : (
              <Input
                type={f.fieldType}
                required={f.required}
                placeholder={f.placeholder}
                className="bg-white/5 border-white/10 focus-visible:ring-[var(--primary)] text-base h-11"
                style={{ color: "var(--text)" }}
                onChange={(e) => setFormData((p) => ({ ...p, [f.label]: e.target.value }))}
              />
            )}
          </div>
        ))}

        <Button
          type="submit"
          disabled={submit.isPending}
          className="w-full mt-4 transition-all h-11 text-base font-medium"
          style={{ backgroundColor: "var(--primary)", color: "#fff", borderRadius: "calc(var(--radius) - 2px)" }}
        >
          {submit.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : config.buttonLabel || "Enviar"}
        </Button>
      </form>
    </div>
  );
}

function QuizView({ interaction, onComplete }: { interaction: Interaction; onComplete: () => void }) {
  const { config } = interaction;
  const [selected, setSelected] = useState<number | null>(null);
  const [answered, setAnswered] = useState(false);
  const submit = useSubmitLead();

  const options = config.options || [];
  const correct = config.correctOption;

  const choose = async (idx: number) => {
    if (answered) return;
    setSelected(idx);
    setAnswered(true);
    // Record the answer as a lead entry (best-effort)
    try {
      await submit.mutateAsync({
        id: interaction.id,
        data: {
          data: {
            question: config.question || interaction.title,
            answer: options[idx] ?? String(idx),
            correct: correct != null ? String(idx === correct) : "n/a",
          },
        },
      });
    } catch (err) {
      console.error(err);
    }
    setTimeout(onComplete, 1800);
  };

  return (
    <div className="h-full flex flex-col p-6 overflow-y-auto no-scrollbar">
      {config.headline && <h2 className="text-xl font-semibold mb-1 leading-tight">{config.headline}</h2>}
      <p className="text-lg font-medium mb-4">{config.question || interaction.title}</p>
      <div className="space-y-2">
        {options.map((opt, i) => {
          const isSelected = selected === i;
          const showResult = answered && correct != null;
          const isCorrect = showResult && i === correct;
          const isWrong = showResult && isSelected && i !== correct;
          return (
            <button
              key={i}
              type="button"
              onClick={() => choose(i)}
              disabled={answered}
              className="w-full text-left px-4 py-3.5 border transition-all text-base font-medium min-h-[44px]"
              style={{
                borderRadius: "calc(var(--radius) - 2px)",
                borderColor: isCorrect ? "#22c55e" : isWrong ? "#ef4444" : isSelected ? "var(--primary)" : "rgba(255,255,255,0.15)",
                backgroundColor: isCorrect
                  ? "rgba(34,197,94,0.15)"
                  : isWrong
                    ? "rgba(239,68,68,0.15)"
                    : isSelected
                      ? "color-mix(in srgb, var(--primary) 15%, transparent)"
                      : "rgba(255,255,255,0.05)",
                color: "var(--text)",
              }}
            >
              <span className="flex items-center justify-between gap-2">
                {opt}
                {isCorrect && <Check className="w-4 h-4 text-green-500 shrink-0" />}
                {isWrong && <X className="w-4 h-4 text-red-500 shrink-0" />}
              </span>
            </button>
          );
        })}
      </div>
      {answered && (
        <p className="text-sm mt-3 opacity-80 animate-in fade-in">
          {correct == null
            ? config.successMessage || "Resposta registrada!"
            : selected === correct
              ? config.successMessage || "Resposta correta!"
              : "Resposta incorreta."}
        </p>
      )}
    </div>
  );
}

function LinkButtonView({ interaction, onComplete }: { interaction: Interaction; onComplete: () => void }) {
  const { config } = interaction;
  const url = safeHttpUrl(config.url);
  return (
    <div className="h-full flex flex-col items-center justify-center p-6 text-center gap-3">
      {config.headline && <h2 className="text-xl font-semibold leading-tight">{config.headline}</h2>}
      {config.subtext && <p className="text-sm opacity-80">{config.subtext}</p>}
      <a
        href={url || "#"}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => {
          if (!url) {
            e.preventDefault();
            return;
          }
          onComplete();
        }}
        className={`inline-flex items-center justify-center gap-2 font-medium text-base transition-transform hover:scale-105 min-h-[44px] ${buttonShape(config).className}`}
        style={buttonShape(config).style}
      >
        {config.buttonLabel || "Saiba mais"}
        <ExternalLink className="w-4 h-4" />
      </a>
    </div>
  );
}
