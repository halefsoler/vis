import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useConfirm } from "@/components/confirm-dialog";
import {
  useListPlaylists,
  useCreatePlaylist,
  useUpdatePlaylist,
  useDeletePlaylist,
  useGetPlaylist,
  useRemovePlaylistVideo,
  useReorderPlaylistVideos,
  getListPlaylistsQueryKey,
  getGetPlaylistQueryKey,
  type Playlist,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  ListVideo,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Copy,
  Check,
  ExternalLink,
  Loader2,
  Pencil,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

/** Studio home section for creating and managing playlists. */
export function PlaylistsSection() {
  const { data: playlists = [], isLoading } = useListPlaylists();
  const createPlaylist = useCreatePlaylist();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [newName, setNewName] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    try {
      const playlist = await createPlaylist.mutateAsync({ data: { name } });
      setNewName("");
      queryClient.invalidateQueries({ queryKey: getListPlaylistsQueryKey() });
      setOpenId(playlist.id);
    } catch {
      toast({ variant: "destructive", description: "Erro ao criar playlist." });
    }
  };

  return (
    <div className="mt-16">
      <div className="flex items-end justify-between mb-6 gap-4 flex-wrap">
        <h2 className="text-2xl font-light text-foreground">Playlists</h2>
        <div className="flex items-center gap-2">
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleCreate(); }}
            placeholder="Nome da nova playlist"
            className="w-56 h-9 bg-muted border-border"
            disabled={createPlaylist.isPending}
          />
          <Button size="sm" className="h-9" onClick={handleCreate} disabled={!newName.trim() || createPlaylist.isPending}>
            <Plus className="w-4 h-4 mr-1" /> Criar
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-pulse">
          {[1, 2].map((i) => <div key={i} className="h-24 bg-muted rounded-2xl" />)}
        </div>
      ) : playlists.length === 0 ? (
        <div className="text-center py-12 border border-border rounded-3xl bg-muted/20 backdrop-blur">
          <ListVideo className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">
            Crie uma playlist para reproduzir vários vídeos interativos em sequência num único link.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {playlists.map((p) => (
            <Card
              key={p.id}
              className="bg-card/60 backdrop-blur border-border shadow-xl hover:border-border/80 transition-all cursor-pointer"
              onClick={() => setOpenId(p.id)}
            >
              <CardContent className="p-5 flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <ListVideo className="w-6 h-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg text-foreground font-medium truncate">{p.name}</h3>
                  <p className="text-sm text-muted-foreground">
                    {p.videoCount} {p.videoCount === 1 ? "vídeo" : "vídeos"}
                  </p>
                </div>
                <Pencil className="w-4 h-4 text-muted-foreground shrink-0" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {openId !== null && (
        <ManagePlaylistDialog
          playlistId={openId}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}

function ManagePlaylistDialog({ playlistId, onClose }: { playlistId: number; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: playlist, isLoading } = useGetPlaylist(playlistId, {
    query: { queryKey: getGetPlaylistQueryKey(playlistId) },
  });
  const updatePlaylist = useUpdatePlaylist();
  const deletePlaylist = useDeletePlaylist();
  const confirm = useConfirm();
  const removeVideo = useRemovePlaylistVideo();
  const reorder = useReorderPlaylistVideos();

  const [name, setName] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const busy = updatePlaylist.isPending || deletePlaylist.isPending || removeVideo.isPending || reorder.isPending;

  const playlistUrl = `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}/playlist/${playlistId}`;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: getListPlaylistsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetPlaylistQueryKey(playlistId) });
  };

  const fail = () => toast({ variant: "destructive", description: "Erro ao atualizar a playlist." });

  const handleRename = async () => {
    const next = (name ?? "").trim();
    if (!playlist || !next || next === playlist.name) return;
    try {
      await updatePlaylist.mutateAsync({ id: playlistId, data: { name: next } });
      invalidate();
      toast({ description: "Playlist renomeada." });
    } catch { fail(); }
  };

  const handleDelete = async () => {
    const ok = await confirm({
      title: "Excluir esta playlist?",
      description: "Os vídeos não serão excluídos, só a playlist.",
      confirmLabel: "Excluir",
      destructive: true,
      rememberKey: "delete-playlist",
    });
    if (!ok) return;
    try {
      await deletePlaylist.mutateAsync({ id: playlistId });
      queryClient.invalidateQueries({ queryKey: getListPlaylistsQueryKey() });
      toast({ description: "Playlist excluída." });
      onClose();
    } catch { fail(); }
  };

  const handleRemove = async (videoId: number) => {
    try {
      await removeVideo.mutateAsync({ id: playlistId, videoId });
      invalidate();
    } catch { fail(); }
  };

  const handleMove = async (from: number, to: number) => {
    if (!playlist || to < 0 || to >= playlist.items.length) return;
    const ids = playlist.items.map((i) => i.videoId);
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved!);
    try {
      await reorder.mutateAsync({ id: playlistId, data: { videoIds: ids } });
      invalidate();
    } catch { fail(); }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(playlistUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Gerenciar playlist</DialogTitle>
          <DialogDescription>
            Renomeie, ordene os vídeos e compartilhe o link público da playlist.
          </DialogDescription>
        </DialogHeader>

        {isLoading || !playlist ? (
          <div className="py-10 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="space-y-5">
            <div className="space-y-2">
              <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Nome</label>
              <div className="flex items-center gap-2">
                <Input
                  value={name ?? playlist.name}
                  onChange={(e) => setName(e.target.value)}
                  className="flex-1 h-9 bg-muted border-border"
                  disabled={busy}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-9"
                  onClick={handleRename}
                  disabled={busy || !(name ?? playlist.name).trim() || (name ?? playlist.name).trim() === playlist.name}
                >
                  Renomear
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Link público</label>
              <div className="flex items-center gap-2">
                <code className="flex-1 text-xs bg-muted border border-border rounded-lg px-3 py-2.5 truncate text-muted-foreground">
                  {playlistUrl}
                </code>
                <Button variant="secondary" size="icon" className="w-9 h-9 shrink-0" onClick={copyLink} aria-label="Copiar link">
                  {copied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                </Button>
                <Button asChild variant="secondary" size="icon" className="w-9 h-9 shrink-0" aria-label="Abrir playlist">
                  <a href={playlistUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Vídeos ({playlist.items.length})
              </label>
              {playlist.items.length === 0 ? (
                <p className="text-sm text-muted-foreground py-2">
                  Nenhum vídeo ainda. Use "Publicar &gt; Adicionar numa playlist" no editor de um vídeo.
                </p>
              ) : (
                <ul className="space-y-2">
                  {playlist.items.map((item, i) => (
                    <li key={item.videoId} className="flex items-center gap-3 bg-muted/50 border border-border rounded-lg px-3 py-2">
                      <span className="text-xs font-mono text-muted-foreground w-5 text-right shrink-0">{i + 1}.</span>
                      {item.thumbnailUrl ? (
                        <img src={item.thumbnailUrl} alt="" className="w-12 h-7 object-cover rounded shrink-0" />
                      ) : (
                        <div className="w-12 h-7 bg-muted rounded shrink-0" />
                      )}
                      <span className="flex-1 min-w-0 text-sm truncate">{item.title}</span>
                      <Button variant="ghost" size="icon" className="w-7 h-7" disabled={busy || i === 0} onClick={() => handleMove(i, i - 1)} aria-label="Mover para cima">
                        <ArrowUp className="w-4 h-4" />
                      </Button>
                      <Button variant="ghost" size="icon" className="w-7 h-7" disabled={busy || i === playlist.items.length - 1} onClick={() => handleMove(i, i + 1)} aria-label="Mover para baixo">
                        <ArrowDown className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="w-7 h-7 text-destructive hover:text-destructive"
                        disabled={busy}
                        onClick={() => handleRemove(item.videoId)}
                        aria-label="Remover da playlist"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        <DialogFooter className="flex-row justify-between sm:justify-between">
          <Button variant="ghost" className="text-destructive hover:text-destructive hover:bg-destructive/10" onClick={handleDelete} disabled={busy}>
            <Trash2 className="w-4 h-4 mr-2" /> Excluir playlist
          </Button>
          <Button variant="secondary" onClick={onClose}>Fechar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
