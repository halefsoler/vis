import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Check, User } from "lucide-react";
import { CURSOR_PRESETS, cursorSvgUrl, useCursor } from "@/components/cursor-provider";
import { useEffect, useState } from "react";

export function ProfileDialog({ triggerClassName }: { triggerClassName?: string }) {
  const { color, setColor, enabled, setEnabled } = useCursor();
  const [name, setName] = useState(() => localStorage.getItem("vis-author") || "");

  useEffect(() => {
    localStorage.setItem("vis-author", name);
  }, [name]);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button className={triggerClassName} aria-label="Perfil">
          <User className="w-5 h-5" strokeWidth={1.5} />
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Perfil</DialogTitle>
          <DialogDescription>Suas preferências pessoais neste navegador.</DialogDescription>
        </DialogHeader>

        <div className="space-y-6 mt-2">
          <div className="space-y-2">
            <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Seu nome</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Como você aparece nos comentários"
            />
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium">Ponteiro personalizado</div>
                <div className="text-xs text-muted-foreground">Usa o ponteiro do estúdio na cor que você escolher.</div>
              </div>
              <Switch checked={enabled} onCheckedChange={setEnabled} />
            </div>

            <div className={enabled ? "" : "opacity-40 pointer-events-none"}>
              <div className="flex flex-wrap gap-2">
                {CURSOR_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    onClick={() => setColor(preset.value)}
                    title={preset.label}
                    aria-label={preset.label}
                    className={`w-9 h-9 rounded-full border-2 flex items-center justify-center transition-transform hover:scale-110 ${
                      color.toLowerCase() === preset.value.toLowerCase() ? "border-foreground" : "border-transparent"
                    }`}
                    style={{ backgroundColor: preset.value }}
                  >
                    {color.toLowerCase() === preset.value.toLowerCase() && (
                      <Check className="w-4 h-4 text-black/70" />
                    )}
                  </button>
                ))}
                <label className="w-9 h-9 rounded-full border border-dashed border-border flex items-center justify-center overflow-hidden relative">
                  <span className="text-[10px] text-muted-foreground">+</span>
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="absolute inset-0 opacity-0"
                    aria-label="Cor personalizada"
                  />
                </label>
              </div>

              <div
                className="mt-4 h-20 rounded-lg border border-border bg-muted/40 flex items-center justify-center text-xs text-muted-foreground"
                style={{ cursor: `${cursorSvgUrl(color)}, auto` }}
              >
                Passe o mouse aqui para ver o ponteiro
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
