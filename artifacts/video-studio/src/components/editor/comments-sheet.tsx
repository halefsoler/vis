import { useState, useEffect } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ShimmerInput } from "@/components/ui/shimmer-input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { MessageSquare, Trash2, Edit2, Check, X, MousePointer2 } from "lucide-react";
import { 
  useListComments, 
  useCreateComment, 
  useUpdateComment, 
  useDeleteComment,
  getListCommentsQueryKey,
  Interaction,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

interface CommentsSheetProps {
  videoId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  interactions: Interaction[];
  selectedInteractionId: number | null;
  onSelectInteraction: (id: number | null) => void;
}

export function CommentsSheet({ videoId, open, onOpenChange, interactions, selectedInteractionId, onSelectInteraction }: CommentsSheetProps) {
  const queryClient = useQueryClient();
  const { data: comments = [] } = useListComments(videoId, { query: { enabled: open, queryKey: getListCommentsQueryKey(videoId) } });
  
  const createComment = useCreateComment();
  const updateComment = useUpdateComment();
  const deleteComment = useDeleteComment();

  const [authorName, setAuthorName] = useState(() => localStorage.getItem("vis-author") || "");
  const [newBody, setNewBody] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editBody, setEditBody] = useState("");
  const [linkedInteractions, setLinkedInteractions] = useState<number[]>([]);

  // Quando abre com um card selecionado, pré-vincular
  useEffect(() => {
    if (open && selectedInteractionId && !linkedInteractions.includes(selectedInteractionId)) {
      setLinkedInteractions(prev => [...prev, selectedInteractionId]);
    }
  }, [open, selectedInteractionId]);

  const handleSubmit = async () => {
    if (!authorName.trim() || !newBody.trim()) return;
    
    localStorage.setItem("vis-author", authorName.trim());
    
    try {
      await createComment.mutateAsync({
        id: videoId,
        data: {
          author: authorName.trim(),
          body: newBody.trim(),
          interactionIds: linkedInteractions,
        }
      });
      setNewBody("");
      setLinkedInteractions([]);
      queryClient.invalidateQueries({ queryKey: getListCommentsQueryKey(videoId) });
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdate = async (id: number) => {
    if (!editBody.trim()) return;
    try {
      await updateComment.mutateAsync({
        id,
        data: { body: editBody.trim() }
      });
      setEditingId(null);
      queryClient.invalidateQueries({ queryKey: getListCommentsQueryKey(videoId) });
    } catch (err) {
      console.error(err);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await deleteComment.mutateAsync({ id });
      queryClient.invalidateQueries({ queryKey: getListCommentsQueryKey(videoId) });
    } catch (err) {
      console.error(err);
    }
  };

  const toggleInteractionLink = (id: number) => {
    setLinkedInteractions(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return new Intl.DateTimeFormat('pt-BR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-md flex flex-col p-0 border-l border-border bg-card/95 backdrop-blur">
        <SheetHeader className="p-6 pb-4 border-b border-border text-left">
          <SheetTitle className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5" /> Comentários
          </SheetTitle>
        </SheetHeader>

        <ScrollArea className="flex-1 p-6">
          <div className="space-y-6">
            {comments.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">
                Nenhum comentário ainda. Inicie a conversa abaixo.
              </p>
            ) : (
              comments.map(comment => (
                <div key={comment.id} className="flex gap-3 group">
                  <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-medium uppercase shrink-0 mt-1">
                    {comment.author.slice(0, 2)}
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{comment.author}</span>
                        <span className="text-xs text-muted-foreground">{formatDate(comment.createdAt)}</span>
                      </div>
                      <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
                        <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground" onClick={() => { setEditingId(comment.id); setEditBody(comment.body); }}>
                          <Edit2 className="w-3 h-3" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-destructive" onClick={() => handleDelete(comment.id)}>
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    </div>

                    {editingId === comment.id ? (
                      <div className="space-y-2 mt-2">
                        <Textarea 
                          value={editBody} 
                          onChange={e => setEditBody(e.target.value)} 
                          className="min-h-[80px] text-sm resize-none bg-background"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <Button variant="ghost" size="sm" onClick={() => setEditingId(null)} className="h-7 text-xs">Cancelar</Button>
                          <Button size="sm" onClick={() => handleUpdate(comment.id)} className="h-7 text-xs" disabled={updateComment.isPending}>Salvar</Button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-foreground/90 whitespace-pre-wrap">{comment.body}</p>
                    )}

                    {comment.interactionIds && comment.interactionIds.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {comment.interactionIds.map(id => {
                          const inter = interactions.find(x => x.id === id);
                          if (!inter) return null;
                          const isSelected = selectedInteractionId === id;
                          return (
                            <Badge 
                              key={id} 
                              variant={isSelected ? "default" : "secondary"}
                              className={`text-[10px] py-0 h-5 px-1.5 cursor-pointer flex items-center gap-1 ${isSelected ? '' : 'hover:bg-secondary/80'}`}
                              onClick={() => onSelectInteraction(id)}
                            >
                              <MousePointer2 className="w-3 h-3" />
                              <span className="truncate max-w-[100px]">{inter.title}</span>
                            </Badge>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </ScrollArea>

        <div className="p-4 border-t border-border bg-muted/30">
          <div className="space-y-3">
            {!localStorage.getItem("vis-author") && (
              <Input 
                placeholder="Seu nome" 
                value={authorName} 
                onChange={(e) => setAuthorName(e.target.value)} 
                className="h-8 text-sm"
              />
            )}
            <div className="space-y-2">
              <ShimmerInput 
                value={newBody}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewBody(e.target.value)}
                placeholder="Escreva um comentário..."
                className="text-sm border-input bg-background/50"
              />
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {linkedInteractions.map(id => {
                    const inter = interactions.find(x => x.id === id);
                    if (!inter) return null;
                    return (
                      <Badge key={id} variant="outline" className="text-[10px] py-0 h-5 px-1.5 flex items-center gap-1 bg-background">
                        <span className="truncate max-w-[100px]">{inter.title}</span>
                        <X className="w-3 h-3 cursor-pointer hover:text-destructive" onClick={() => toggleInteractionLink(id)} />
                      </Badge>
                    );
                  })}
                </div>
                
                <div className="flex items-center justify-between gap-2">
                  <Select onValueChange={(val) => toggleInteractionLink(Number(val))}>
                    <SelectTrigger className="h-8 text-xs flex-1 w-auto border-dashed">
                      <SelectValue placeholder="Vincular cards..." />
                    </SelectTrigger>
                    <SelectContent>
                      {interactions.map(inter => (
                        <SelectItem key={inter.id} value={inter.id.toString()} disabled={linkedInteractions.includes(inter.id)}>
                          {inter.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button 
                    size="sm" 
                    className="h-8 text-xs px-4" 
                    onClick={handleSubmit}
                    disabled={createComment.isPending || !newBody.trim() || !authorName.trim()}
                  >
                    Enviar
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
