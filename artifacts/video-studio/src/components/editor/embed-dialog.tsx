import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Copy, Check, ExternalLink, Code2, ListVideo, Globe, ChevronLeft, Plus, Loader2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListPlaylists,
  useCreatePlaylist,
  useAddPlaylistVideo,
  getListPlaylistsQueryKey,
  getGetPlaylistQueryKey,
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";

type DeployOption = "html" | "playlist" | "hotsite" | null;

export function EmbedDialog({ videoId }: { videoId: number }) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [option, setOption] = useState<DeployOption>(null);

  const baseUrl = useMemo(() => {
    const base = import.meta.env.BASE_URL.replace(/\/$/, "");
    return `${window.location.origin}${base}`;
  }, []);

  const watchUrl = `${baseUrl}/watch/${videoId}`;
  const embedCode = `<iframe src="${watchUrl}" width="100%" height="480" style="border:0;border-radius:12px;max-width:854px;aspect-ratio:16/9;" allow="autoplay; fullscreen" allowfullscreen loading="lazy"></iframe>`;

  const copy = async (text: string, setFlag: (v: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(text);
      setFlag(true);
      setTimeout(() => setFlag(false), 2000);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <Dialog onOpenChange={(open) => { if (!open) setOption(null); }}>
      <DialogTrigger asChild>
        <Button className="bg-primary text-primary-foreground rounded-full px-6">Deploy</Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          {option !== null && (
            <button
              onClick={() => setOption(null)}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors mb-1 w-fit"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Voltar
            </button>
          )}
          <DialogTitle>
            {option === "html"
              ? "HTML para qualquer site"
              : option === "playlist"
              ? "Adicionar numa playlist"
              : option === "hotsite"
              ? "Hotsite do vídeo"
              : "Deploy do vídeo interativo"}
          </DialogTitle>
          <DialogDescription>
            {option === "html"
              ? "Copie o código e cole em qualquer página do seu site."
              : option === "playlist"
              ? "Agrupe vários vídeos interativos num único link que os reproduz em sequência."
              : option === "hotsite"
              ? "Uma página dedicada apenas com o vídeo e o player interativo."
              : "Escolha como você quer distribuir este vídeo."}
          </DialogDescription>
        </DialogHeader>

        {option === null && (
          <div className="space-y-2 mt-2">
            <button
              onClick={() => setOption("html")}
              className="w-full flex items-start gap-3 p-4 rounded-xl border border-border hover:border-primary/50 hover:bg-accent/40 transition-colors text-left"
            >
              <Code2 className="w-5 h-5 text-primary mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-medium">HTML para qualquer site</div>
                <div className="text-xs text-muted-foreground mt-0.5">Código de incorporação (iframe) para colar no seu site, blog ou landing page.</div>
              </div>
            </button>

            <button
              onClick={() => setOption("playlist")}
              className="w-full flex items-start gap-3 p-4 rounded-xl border border-border hover:border-primary/50 hover:bg-accent/40 transition-colors text-left"
            >
              <ListVideo className="w-5 h-5 text-primary mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-medium">Adicionar numa playlist</div>
                <div className="text-xs text-muted-foreground mt-0.5">Agrupe vários vídeos interativos numa sequência.</div>
              </div>
            </button>

            <button
              onClick={() => setOption("hotsite")}
              className="w-full flex items-start gap-3 p-4 rounded-xl border border-border hover:border-primary/50 hover:bg-accent/40 transition-colors text-left"
            >
              <Globe className="w-5 h-5 text-primary mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-medium">Subir num hotsite</div>
                <div className="text-xs text-muted-foreground mt-0.5">Página dedicada apenas com o vídeo e o player, pronta para compartilhar.</div>
              </div>
            </button>
          </div>
        )}

        {option === "html" && (
          <div className="space-y-4 mt-2">
            <div className="relative">
              <pre className="text-xs bg-muted border border-border rounded-lg p-3 pr-12 whitespace-pre-wrap break-all font-mono text-muted-foreground">
                {embedCode}
              </pre>
              <Button
                variant="secondary"
                size="icon"
                className="absolute top-2 right-2 w-8 h-8"
                onClick={() => copy(embedCode, setCopiedCode)}
                aria-label="Copiar código"
              >
                {copiedCode ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              O player exibe as interações e captura leads automaticamente. Os leads aparecem na página "Analytics".
            </p>
          </div>
        )}

        {option === "playlist" && (
          <AddToPlaylistSection videoId={videoId} baseUrl={baseUrl} />
        )}

        {option === "hotsite" && (
          <div className="space-y-4 mt-2">
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs bg-muted border border-border rounded-lg px-3 py-2.5 truncate text-muted-foreground">
                {watchUrl}
              </code>
              <Button
                variant="secondary"
                size="icon"
                className="w-9 h-9 shrink-0"
                onClick={() => copy(watchUrl, setCopiedLink)}
                aria-label="Copiar link"
              >
                {copiedLink ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
              </Button>
              <Button asChild variant="secondary" size="icon" className="w-9 h-9 shrink-0" aria-label="Abrir hotsite">
                <a href={watchUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="w-4 h-4" />
                </a>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Compartilhe este link: quem abrir vê apenas o vídeo com o player interativo, sem o estúdio.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function AddToPlaylistSection({ videoId, baseUrl }: { videoId: number; baseUrl: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: playlists = [], isLoading } = useListPlaylists();
  const createPlaylist = useCreatePlaylist();
  const addVideo = useAddPlaylistVideo();

  const [selectedId, setSelectedId] = useState<string>("");
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [addedPlaylistId, setAddedPlaylistId] = useState<number | null>(null);
  const [copiedPlaylistLink, setCopiedPlaylistLink] = useState(false);

  const busy = createPlaylist.isPending || addVideo.isPending;
  const playlistUrl = addedPlaylistId ? `${baseUrl}/playlist/${addedPlaylistId}` : null;

  const invalidate = (id: number) => {
    queryClient.invalidateQueries({ queryKey: getListPlaylistsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetPlaylistQueryKey(id) });
  };

  const addToPlaylist = async (playlistId: number) => {
    await addVideo.mutateAsync({ id: playlistId, data: { videoId } });
    invalidate(playlistId);
    setAddedPlaylistId(playlistId);
    toast({ description: "Vídeo adicionado à playlist." });
  };

  const handleAdd = async () => {
    try {
      if (creating) {
        if (!newName.trim()) return;
        const playlist = await createPlaylist.mutateAsync({ data: { name: newName.trim() } });
        await addToPlaylist(playlist.id);
        setCreating(false);
        setNewName("");
        setSelectedId(String(playlist.id));
      } else {
        if (!selectedId) return;
        await addToPlaylist(parseInt(selectedId, 10));
      }
    } catch {
      toast({ variant: "destructive", description: "Erro ao adicionar à playlist." });
    }
  };

  const copyPlaylistLink = async () => {
    if (!playlistUrl) return;
    try {
      await navigator.clipboard.writeText(playlistUrl);
      setCopiedPlaylistLink(true);
      setTimeout(() => setCopiedPlaylistLink(false), 2000);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="space-y-3 mt-2">
      <div className="flex items-center gap-2">
        {creating ? (
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nome da nova playlist"
            className="flex-1 h-9 bg-muted border-border"
            disabled={busy}
          />
        ) : (
          <Select value={selectedId} onValueChange={setSelectedId} disabled={busy || isLoading}>
            <SelectTrigger className="flex-1 h-9 bg-muted border-border">
              <SelectValue placeholder={playlists.length ? "Escolha uma playlist" : "Nenhuma playlist ainda"} />
            </SelectTrigger>
            <SelectContent>
              {playlists.map((p) => (
                <SelectItem key={p.id} value={String(p.id)}>
                  {p.name} ({p.videoCount} {p.videoCount === 1 ? "vídeo" : "vídeos"})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Button
          variant="secondary"
          size="sm"
          className="h-9 shrink-0"
          onClick={() => { setCreating((c) => !c); setNewName(""); }}
          disabled={busy}
        >
          {creating ? "Escolher existente" : (<><Plus className="w-4 h-4 mr-1" /> Nova</>)}
        </Button>
        <Button
          size="sm"
          className="h-9 shrink-0"
          onClick={handleAdd}
          disabled={busy || (creating ? !newName.trim() : !selectedId)}
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Adicionar"}
        </Button>
      </div>
      {playlistUrl && (
        <div className="flex items-center gap-2 pt-1">
          <code className="flex-1 text-xs bg-muted border border-border rounded-lg px-3 py-2.5 truncate text-muted-foreground">
            {playlistUrl}
          </code>
          <Button
            variant="secondary"
            size="icon"
            className="w-9 h-9 shrink-0"
            onClick={copyPlaylistLink}
            aria-label="Copiar link da playlist"
          >
            {copiedPlaylistLink ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
          </Button>
          <Button asChild variant="secondary" size="icon" className="w-9 h-9 shrink-0" aria-label="Abrir playlist">
            <a href={playlistUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="w-4 h-4" />
            </a>
          </Button>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Gerencie a ordem dos vídeos na seção "Playlists" da página inicial.
      </p>
    </div>
  );
}
