import { useState, useRef, useEffect } from "react";
import { useParams, Link } from "wouter";
import { 
  useGetVideo, 
  useListInteractions,
  useGetBranding,
  Interaction,
  InteractionKind,
  Branding,
  getGetVideoQueryKey,
  getListInteractionsQueryKey,
  getGetBrandingQueryKey,
} from "@workspace/api-client-react";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable";
import { ArrowLeft, Loader2, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CanvasArea } from "@/components/editor/canvas-area";
import { VideoPanel } from "@/components/editor/video-panel";
import { EditorSidebar } from "@/components/editor/editor-sidebar";
import { CommentsSheet } from "@/components/editor/comments-sheet";
import type { NewCommentDraft } from "@/components/editor/new-comment-dialog";
import { ProjectTabs } from "@/components/editor/project-tabs";
import { EmbedDialog } from "@/components/editor/embed-dialog";

import { ThemeToggle } from "@/components/theme-toggle";

export default function Editor() {
  const params = useParams<{ id: string }>();
  const videoId = parseInt(params.id || "0", 10);
  
  const { data: video, isLoading: videoLoading } = useGetVideo(videoId, { query: { enabled: !!videoId, queryKey: getGetVideoQueryKey(videoId) } });
  const { data: interactions = [], isLoading: interLoading } = useListInteractions(videoId, { query: { enabled: !!videoId, queryKey: getListInteractionsQueryKey(videoId) } });
  const { data: branding, isLoading: brandLoading } = useGetBranding(videoId, { query: { enabled: !!videoId, queryKey: getGetBrandingQueryKey(videoId) } });

  // Shared state between VideoPlayer and Canvas
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastPausedInteractions = useRef<Set<number>>(new Set());
  
  const [selectedInteractionId, setSelectedInteractionId] = useState<number | null>(null);
  const [liveDrafts, setLiveDrafts] = useState<Record<number, Partial<Interaction>>>({});

  const [isCommentsOpen, setIsCommentsOpen] = useState(false);
  // Comentário: clicar já prepara a nota (autor e horário) e o próximo clique
  // no canvas fixa. O texto é escrito dentro do próprio card.
  const [pendingComment, setPendingComment] = useState<NewCommentDraft | null>(null);
  const startComment = () =>
    setPendingComment({
      author: localStorage.getItem("vis-author") || "Você",
      body: "",
      timeSec: currentTime,
    });

  useEffect(() => {
    // Check if we need to auto-pause
    if (!isPlaying) return;
    
    for (const inter of interactions) {
      if (inter.pauseOnShow && Math.abs(currentTime - inter.timeSec) < 0.3) {
        if (!lastPausedInteractions.current.has(inter.id)) {
          lastPausedInteractions.current.add(inter.id);
          videoRef.current?.pause();
          setIsPlaying(false);
          setSelectedInteractionId(inter.id);
          break;
        }
      } else if (Math.abs(currentTime - inter.timeSec) > 1) {
        // Clear from the set if we moved far away
        lastPausedInteractions.current.delete(inter.id);
      }
    }
  }, [currentTime, isPlaying, interactions]);

  if (videoLoading || interLoading || brandLoading) {
    return <div className="min-h-screen bg-background flex items-center justify-center text-muted-foreground"><Loader2 className="w-8 h-8 animate-spin" /></div>;
  }

  if (!video) {
    return <div className="min-h-screen flex items-center justify-center text-foreground">Projeto não encontrado.</div>;
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-background text-foreground overflow-hidden">
      
      {/* Project Tabs */}
      <ProjectTabs currentVideoId={video.id} currentVideoTitle={video.title} />

      {/* Top Navbar (kept minimal since many actions moved to sidebar) */}
      <header className="h-14 bg-card/80 backdrop-blur border-b border-border flex items-center justify-end px-4 z-10 shrink-0">
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <EmbedDialog videoId={video.id} />
        </div>
      </header>

      {/* Editor Workspace */}
      <div className="flex-1 min-h-0 relative">
        <EditorSidebar 
          video={video} 
          branding={branding} 
          onOpenComments={startComment}
        />

        <CommentsSheet 
          videoId={video.id}
          open={isCommentsOpen}
          onOpenChange={setIsCommentsOpen}
          interactions={interactions}
          selectedInteractionId={selectedInteractionId}
          onSelectInteraction={setSelectedInteractionId}
        />

        <ResizablePanelGroup direction="horizontal">
          {/* Canvas Area (Left) */}
          <ResizablePanel defaultSize={65} minSize={30} className="relative">
            <CanvasArea 
              video={video}
              branding={branding}
              interactions={interactions}
              selectedId={selectedInteractionId}
              currentTime={currentTime}
              onSelect={setSelectedInteractionId}
              onOpenComments={startComment}
              pendingComment={pendingComment}
              onPendingCommentResolved={() => setPendingComment(null)}
              liveDrafts={liveDrafts}
              onLiveChange={(id, draft) => {
                if (draft === null) {
                  setLiveDrafts(prev => {
                    const next = { ...prev };
                    delete next[id];
                    return next;
                  });
                } else {
                  setLiveDrafts(prev => ({ ...prev, [id]: { ...prev[id], ...draft } }));
                }
              }}
            />
          </ResizablePanel>

          <ResizableHandle className="w-1 bg-border hover:bg-primary/50 transition-colors" />

          {/* Video & Timeline Panel (Right) */}
          <ResizablePanel defaultSize={35} minSize={25} className="flex flex-col bg-card border-l border-border">
            <VideoPanel 
              video={video}
              interactions={interactions}
              videoRef={videoRef}
              currentTime={currentTime}
              onTimeUpdate={setCurrentTime}
              isPlaying={isPlaying}
              onPlayingChange={setIsPlaying}
              selectedId={selectedInteractionId}
              onSelect={setSelectedInteractionId}
              liveDrafts={liveDrafts}
              onLiveChange={(id, draft) => {
                if (draft === null) {
                  setLiveDrafts(prev => {
                    const next = { ...prev };
                    delete next[id];
                    return next;
                  });
                } else {
                  setLiveDrafts(prev => ({ ...prev, [id]: { ...prev[id], ...draft } }));
                }
              }}
            />
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
    </div>
  );
}
