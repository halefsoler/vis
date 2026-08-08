import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Users, Mail, Loader2, Trash2 } from "lucide-react";
import { 
  useListTeamMembers, 
  useCreateTeamMember, 
  useUpdateTeamMember, 
  useDeleteTeamMember,
  getListTeamMembersQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

interface TeamDialogProps {
  triggerClassName?: string;
}

export function TeamDialog({ triggerClassName }: TeamDialogProps) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"editor" | "viewer" | "commenter">("editor");
  const [error, setError] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const { data: members, isLoading } = useListTeamMembers({ query: { enabled: open, queryKey: getListTeamMembersQueryKey() } });
  
  const createMember = useCreateTeamMember();
  const updateMember = useUpdateTeamMember();
  const deleteMember = useDeleteTeamMember();

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email) return;

    try {
      await createMember.mutateAsync({ data: { email, role } });
      setEmail("");
      queryClient.invalidateQueries({ queryKey: getListTeamMembersQueryKey() });
    } catch (err: any) {
      if (err.status === 409) {
        setError("Este e-mail já foi convidado.");
      } else {
        setError("Erro ao convidar membro.");
      }
    }
  };

  const handleUpdateRole = async (id: number, newRole: "editor" | "viewer" | "commenter") => {
    try {
      await updateMember.mutateAsync({ id, data: { role: newRole } });
      queryClient.invalidateQueries({ queryKey: getListTeamMembersQueryKey() });
    } catch (err) {
      console.error(err);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await deleteMember.mutateAsync({ id });
      queryClient.invalidateQueries({ queryKey: getListTeamMembersQueryKey() });
    } catch (err) {
      console.error(err);
    }
  };

  const roleLabels = {
    editor: "Editor",
    viewer: "Visualizador",
    commenter: "Comentador",
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <div className={triggerClassName}>
          <Users className="w-5 h-5" strokeWidth={1.5} />
        </div>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Equipe do Projeto</DialogTitle>
          <DialogDescription>
            Convide membros para colaborar neste vídeo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 pt-4">
          <form onSubmit={handleInvite} className="flex items-start gap-2">
            <div className="flex-1 space-y-1">
              <div className="relative">
                <Mail className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input 
                  type="email"
                  placeholder="E-mail do colega"
                  className="pl-9"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setError(null); }}
                  required
                />
              </div>
              {error && <p className="text-xs text-destructive px-1">{error}</p>}
            </div>
            <Select value={role} onValueChange={(val: any) => setRole(val)}>
              <SelectTrigger className="w-[140px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="editor">Editor</SelectItem>
                <SelectItem value="viewer">Visualizador</SelectItem>
                <SelectItem value="commenter">Comentador</SelectItem>
              </SelectContent>
            </Select>
            <Button type="submit" disabled={createMember.isPending || !email}>
              {createMember.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Convidar"}
            </Button>
          </form>

          <p className="text-xs text-muted-foreground italic -mt-2">
            Nota: O envio de convites por e-mail será ativado quando o login for configurado. Por enquanto, o acesso é apenas registrado.
          </p>

          <div className="space-y-3">
            <h4 className="text-sm font-medium">Membros com acesso</h4>
            {isLoading ? (
              <div className="flex justify-center py-4"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
            ) : members?.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4 border rounded-md bg-muted/50 border-dashed">
                Nenhum membro convidado ainda.
              </p>
            ) : (
              <div className="space-y-2">
                {members?.map(member => (
                  <div key={member.id} className="flex items-center justify-between p-2 rounded-md hover:bg-muted/50 transition-colors border border-transparent hover:border-border">
                    <div className="flex items-center gap-3 overflow-hidden">
                      <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-medium uppercase shrink-0">
                        {member.email.slice(0, 2)}
                      </div>
                      <div className="truncate">
                        <p className="text-sm font-medium truncate">{member.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Select 
                        value={member.role} 
                        onValueChange={(val: any) => handleUpdateRole(member.id, val)}
                        disabled={updateMember.isPending}
                      >
                        <SelectTrigger className="h-8 w-[120px] text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="editor">Editor</SelectItem>
                          <SelectItem value="viewer">Visualizador</SelectItem>
                          <SelectItem value="commenter">Comentador</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => handleDelete(member.id)}
                        disabled={deleteMember.isPending}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
