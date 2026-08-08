import { useState } from "react";
import { Branding, useUpdateBranding } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Settings } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { getGetBrandingQueryKey } from "@workspace/api-client-react";

export function BrandingDialog({ videoId, initialBranding, triggerClassName }: { videoId: number, initialBranding?: Branding, triggerClassName?: string }) {
  const [open, setOpen] = useState(false);
  const [primaryColor, setPrimaryColor] = useState(initialBranding?.primaryColor || "#10b981");
  const [backgroundColor, setBackgroundColor] = useState(initialBranding?.backgroundColor || "#1c1c1c");
  const [textColor, setTextColor] = useState(initialBranding?.textColor || "#ffffff");
  const [borderRadius, setBorderRadius] = useState(initialBranding?.borderRadius?.toString() || "8");

  const updateBranding = useUpdateBranding();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const handleSave = async () => {
    try {
      await updateBranding.mutateAsync({
        id: videoId,
        data: {
          primaryColor,
          backgroundColor,
          textColor,
          borderRadius: parseInt(borderRadius, 10),
        }
      });
      toast({ description: "Brand kit atualizado com sucesso." });
      queryClient.invalidateQueries({ queryKey: getGetBrandingQueryKey(videoId) });
      setOpen(false);
    } catch (err) {
      toast({ variant: "destructive", description: "Erro ao atualizar brand kit." });
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button className={triggerClassName || "text-muted-foreground hover:text-foreground rounded-full w-10 h-10 flex items-center justify-center transition-colors hover:bg-accent"}>
          <Settings className="w-5 h-5" strokeWidth={1.5} />
        </button>
      </DialogTrigger>
      <DialogContent className="bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle className="text-xl font-light">Brand Kit</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="space-y-2">
            <label className="text-sm text-muted-foreground">Cor Primária</label>
            <div className="flex gap-2">
              <Input type="color" value={primaryColor} onChange={e => setPrimaryColor(e.target.value)} className="w-12 h-10 p-1 bg-muted border-border cursor-pointer" />
              <Input value={primaryColor} onChange={e => setPrimaryColor(e.target.value)} className="flex-1 bg-muted border-border text-foreground" />
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-sm text-muted-foreground">Cor de Fundo (Pop-ups)</label>
            <div className="flex gap-2">
              <Input type="color" value={backgroundColor} onChange={e => setBackgroundColor(e.target.value)} className="w-12 h-10 p-1 bg-muted border-border cursor-pointer" />
              <Input value={backgroundColor} onChange={e => setBackgroundColor(e.target.value)} className="flex-1 bg-muted border-border text-foreground" />
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-sm text-muted-foreground">Cor do Texto</label>
            <div className="flex gap-2">
              <Input type="color" value={textColor} onChange={e => setTextColor(e.target.value)} className="w-12 h-10 p-1 bg-muted border-border cursor-pointer" />
              <Input value={textColor} onChange={e => setTextColor(e.target.value)} className="flex-1 bg-muted border-border text-foreground" />
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-sm text-muted-foreground">Arredondamento de Borda (px)</label>
            <Input type="number" value={borderRadius} onChange={e => setBorderRadius(e.target.value)} className="bg-muted border-border text-foreground" />
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
          <Button onClick={handleSave} disabled={updateBranding.isPending} className="bg-primary text-primary-foreground">Salvar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
