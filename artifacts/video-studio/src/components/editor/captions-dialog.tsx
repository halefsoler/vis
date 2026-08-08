import { useState } from "react";
import { Video, useUpdateVideo, getGetVideoQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Captions, UploadCloud, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { uploadBlob } from "@/lib/upload";

/**
 * Player settings: caption (.vtt) upload/removal and the toggle for
 * interaction markers on the public player's progress bar.
 */
export function CaptionsDialog({ video, triggerClassName }: { video: Video; triggerClassName?: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const updateVideo = useUpdateVideo();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const save = async (data: { captionsUrl?: string | null; showInteractionMarkers?: boolean }, message: string) => {
    setBusy(true);
    try {
      await updateVideo.mutateAsync({ id: video.id, data });
      queryClient.invalidateQueries({ queryKey: getGetVideoQueryKey(video.id) });
      toast({ description: message });
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "Erro ao salvar as configurações.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleFile = async (file: File | null) => {
    if (!file) return;
    if (!/\.vtt$/i.test(file.name)) {
      toast({ variant: "destructive", description: "Envie um arquivo de legendas no formato .vtt (WebVTT)." });
      return;
    }
    setBusy(true);
    try {
      const url = await uploadBlob(file, file.name, "text/vtt");
      await save({ captionsUrl: url }, "Legendas enviadas com sucesso.");
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "Erro ao enviar as legendas.",
      });
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button title="Legendas e player" className={triggerClassName}>
          <Captions className="w-5 h-5" strokeWidth={1.5} />
        </button>
      </DialogTrigger>
      <DialogContent className="bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle className="text-xl font-light">Legendas e Player</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Configure as legendas e os marcadores exibidos no player público deste vídeo.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-6 py-4">
          {/* Captions */}
          <div className="space-y-2">
            <p className="text-sm font-medium">Legendas (arquivo .vtt)</p>
            {video.captionsUrl ? (
              <div className="flex items-center justify-between gap-3 border border-border rounded-lg px-3 py-2">
                <span className="text-sm text-muted-foreground truncate">Legendas configuradas</span>
                <div className="flex items-center gap-2 shrink-0">
                  <label className="text-xs text-primary cursor-pointer hover:underline">
                    Substituir
                    <input type="file" accept=".vtt,text/vtt" className="hidden" disabled={busy}
                      onChange={(e) => { void handleFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
                  </label>
                  <Button
                    variant="ghost" size="sm" disabled={busy}
                    className="text-destructive hover:text-destructive h-7 px-2"
                    onClick={() => void save({ captionsUrl: null }, "Legendas removidas.")}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-border rounded-xl py-6 cursor-pointer hover:border-primary/50 hover:bg-accent/50 transition-colors">
                <UploadCloud className="w-6 h-6 text-muted-foreground/50" />
                <span className="text-sm text-muted-foreground">
                  {busy ? "Enviando..." : "Clique para enviar um arquivo .vtt"}
                </span>
                <input type="file" accept=".vtt,text/vtt" className="hidden" disabled={busy}
                  onChange={(e) => { void handleFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
              </label>
            )}
          </div>

          {/* Markers toggle */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">Marcadores de interações</p>
              <p className="text-xs text-muted-foreground">
                Mostrar pontos na barra de progresso do player público indicando onde há interações.
              </p>
            </div>
            <Switch
              checked={video.showInteractionMarkers}
              disabled={busy}
              onCheckedChange={(checked) =>
                void save(
                  { showInteractionMarkers: checked },
                  checked ? "Marcadores ativados." : "Marcadores desativados.",
                )
              }
            />
          </div>
        </div>

        <div className="flex justify-end">
          <Button variant="ghost" onClick={() => setOpen(false)} className="text-muted-foreground hover:text-foreground">
            Fechar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
