import { Link } from "wouter";
import { Folder, Users, ClipboardList, MessageSquare } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Branding, Video, useListComments, getListCommentsQueryKey } from "@workspace/api-client-react";
import { BrandingDialog } from "./branding-dialog";
import { ReplaceVideoDialog } from "./replace-video-dialog";
import { TeamDialog } from "./team-dialog";
import { ProfileDialog } from "./profile-dialog";
import { Badge } from "@/components/ui/badge";
import { CaptionsDialog } from "./captions-dialog";

interface EditorSidebarProps {
  video: Video;
  branding?: Branding;
  onOpenComments: () => void;
}

// hint: Structural and logic conflict. Both design and behavior differ.
export function EditorSidebar({ video, branding, onOpenComments }: EditorSidebarProps) {
  const { data: comments = [] } = useListComments(video.id, { query: { queryKey: getListCommentsQueryKey(video.id) } });

  return (
    <div className="absolute left-6 top-1/2 -translate-y-1/2 z-50 flex flex-col items-center py-4 px-2 bg-card/90 backdrop-blur border border-border rounded-full shadow-2xl gap-4 min-h-[300px]">
      
      <Tooltip>
        <TooltipTrigger asChild>
          <Link href="/" className="w-10 h-10 rounded-full flex items-center justify-center transition-colors text-muted-foreground hover:bg-accent hover:text-foreground">
            <Folder className="w-5 h-5" strokeWidth={1.5} />
          </Link>
        </TooltipTrigger>
        <TooltipContent side="right" className="bg-popover border-border text-popover-foreground">Voltar aos Projetos</TooltipContent>
      </Tooltip>

      <div className="w-6 h-px bg-border" />

      <Tooltip>
        <TooltipTrigger asChild>
          <div>
            <BrandingDialog videoId={video.id} initialBranding={branding} triggerClassName="w-10 h-10 rounded-full flex items-center justify-center transition-colors text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" />
          </div>
        </TooltipTrigger>
        <TooltipContent side="right" className="bg-popover border-border text-popover-foreground">Brand Kit</TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <div>
            <ReplaceVideoDialog videoId={video.id} currentUrl={video.videoUrl} />
          </div>
        </TooltipTrigger>
        <TooltipContent side="right" className="bg-popover border-border text-popover-foreground">Substituir Vídeo</TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <div>
            <CaptionsDialog video={video} triggerClassName="w-10 h-10 rounded-full flex items-center justify-center transition-colors text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" />
          </div>
        </TooltipTrigger>
        <TooltipContent side="right" className="bg-popover border-border text-popover-foreground">Legendas e Player</TooltipContent>
      </Tooltip>

      <div className="w-6 h-px bg-border" />

      <Tooltip>
        <TooltipTrigger asChild>
          <div>
            <TeamDialog triggerClassName="w-10 h-10 rounded-full flex items-center justify-center transition-colors text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" />
          </div>
        </TooltipTrigger>
        <TooltipContent side="right" className="bg-popover border-border text-popover-foreground">Times</TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <Link href={`/editor/${video.id}/leads`} className="w-10 h-10 rounded-full flex items-center justify-center transition-colors text-muted-foreground hover:bg-accent hover:text-foreground">
            <ClipboardList className="w-5 h-5" strokeWidth={1.5} />
          </Link>
        </TooltipTrigger>
        <TooltipContent side="right" className="bg-popover border-border text-popover-foreground">Analytics</TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <button 
            onClick={onOpenComments}
            className="relative w-10 h-10 rounded-full flex items-center justify-center transition-colors text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <MessageSquare className="w-5 h-5" strokeWidth={1.5} />
            {comments.length > 0 && (
              <Badge className="absolute -top-1 -right-1 w-5 h-5 p-0 flex items-center justify-center text-[10px] bg-primary text-primary-foreground border-2 border-background">
                {comments.length}
              </Badge>
            )}
          </button>
        </TooltipTrigger>
        <TooltipContent side="right" className="bg-popover border-border text-popover-foreground">Comentários</TooltipContent>
      </Tooltip>

      <div className="w-6 h-px bg-border" />

      <Tooltip>
        <TooltipTrigger asChild>
          <div>
            <ProfileDialog triggerClassName="w-10 h-10 rounded-full flex items-center justify-center transition-colors text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" />
          </div>
        </TooltipTrigger>
        <TooltipContent side="right" className="bg-popover border-border text-popover-foreground">Perfil</TooltipContent>
      </Tooltip>

    </div>
  );
}
