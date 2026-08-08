import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useListVideos } from "@workspace/api-client-react";
import { Plus, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";

interface Tab {
  id: number;
  title: string;
}

export function ProjectTabs({ currentVideoId, currentVideoTitle }: { currentVideoId: number, currentVideoTitle: string }) {
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [, setLocation] = useLocation();
  const { data: videos } = useListVideos();
  const [popoverOpen, setPopoverOpen] = useState(false);

  // Load from localStorage on mount and sync with current video
  useEffect(() => {
    let savedTabs: Tab[] = [];
    try {
      const stored = localStorage.getItem("studio.openTabs");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const seen = new Set<number>();
          savedTabs = parsed.filter((t): t is Tab => {
            if (!t || typeof t.id !== "number" || typeof t.title !== "string") return false;
            if (seen.has(t.id)) return false;
            seen.add(t.id);
            return true;
          });
        }
      }
    } catch (e) {
      console.error("Failed to parse tabs from local storage", e);
    }

    // Drop tabs whose project no longer exists (once the list has loaded)
    if (videos) {
      const validIds = new Set(videos.map(v => v.id));
      savedTabs = savedTabs.filter(t => validIds.has(t.id) || t.id === currentVideoId);
    }

    // Ensure current video is in tabs
    const currentInTabs = savedTabs.find(t => t.id === currentVideoId);
    if (!currentInTabs) {
      savedTabs.push({ id: currentVideoId, title: currentVideoTitle });
    } else if (currentInTabs.title !== currentVideoTitle) {
       // Update title if changed
       savedTabs = savedTabs.map(t => t.id === currentVideoId ? { ...t, title: currentVideoTitle } : t);
    }
    
    setTabs(savedTabs);
    localStorage.setItem("studio.openTabs", JSON.stringify(savedTabs));
  }, [currentVideoId, currentVideoTitle, videos]);

  const handleCloseTab = (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    const newTabs = tabs.filter(t => t.id !== id);
    setTabs(newTabs);
    localStorage.setItem("studio.openTabs", JSON.stringify(newTabs));

    if (id === currentVideoId) {
      if (newTabs.length > 0) {
        // Go to the adjacent tab (same index, or the new last one)
        const closedIndex = tabs.findIndex(t => t.id === id);
        const next = newTabs[Math.min(Math.max(closedIndex, 0), newTabs.length - 1)];
        setLocation(`/editor/${next.id}`);
      } else {
        setLocation("/");
      }
    }
  };

  const handleOpenProject = (id: number, title: string) => {
    if (!tabs.find(t => t.id === id)) {
      const newTabs = [...tabs, { id, title }];
      setTabs(newTabs);
      localStorage.setItem("studio.openTabs", JSON.stringify(newTabs));
    }
    setPopoverOpen(false);
    setLocation(`/editor/${id}`);
  };

  return (
    <div className="flex items-center gap-1 overflow-x-auto no-scrollbar bg-background px-2 pt-2 border-b border-border">
      {tabs.map((tab) => {
        const isActive = tab.id === currentVideoId;
        return (
          <div
            key={tab.id}
            onClick={() => setLocation(`/editor/${tab.id}`)}
            className={`group relative flex items-center gap-2 h-10 px-4 max-w-[200px] rounded-t-lg cursor-pointer transition-colors border-t border-x border-transparent ${
              isActive 
                ? 'bg-card border-border text-foreground z-10 before:absolute before:-left-2 before:bottom-0 before:w-2 before:h-2 before:bg-transparent before:shadow-[4px_4px_0_4px_hsl(var(--card))] before:rounded-br-lg after:absolute after:-right-2 after:bottom-0 after:w-2 after:h-2 after:bg-transparent after:shadow-[-4px_4px_0_4px_hsl(var(--card))] after:rounded-bl-lg' 
                : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            <span className="text-sm truncate select-none">{tab.title}</span>
            <div 
              onClick={(e) => handleCloseTab(e, tab.id)}
              className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors ${isActive ? 'hover:bg-accent text-muted-foreground hover:text-foreground' : 'opacity-0 group-hover:opacity-100 hover:bg-accent text-muted-foreground hover:text-foreground'}`}
            >
              <X className="w-3 h-3" />
            </div>
            
            {isActive && (
              <div className="absolute top-0 left-0 right-0 h-[2px] bg-primary rounded-t-lg" />
            )}
          </div>
        );
      })}

      <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
        <PopoverTrigger asChild>
          <button className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-accent hover:text-foreground transition-colors ml-1">
            <Plus className="w-4 h-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-0 bg-card border-border text-foreground overflow-hidden shadow-2xl">
          <div className="px-3 py-2 border-b border-border text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Abrir Projeto
          </div>
          <ScrollArea className="h-64">
            {videos?.length === 0 && (
              <div className="p-4 text-center text-sm text-muted-foreground">Nenhum outro projeto.</div>
            )}
            {videos?.filter(v => !tabs.find(t => t.id === v.id)).map(video => (
              <div
                key={video.id}
                onClick={() => handleOpenProject(video.id, video.title)}
                className="px-3 py-2.5 text-sm hover:bg-accent cursor-pointer truncate transition-colors"
              >
                {video.title}
              </div>
            ))}
            {videos?.filter(v => !tabs.find(t => t.id === v.id)).length === 0 && videos.length > 0 && (
              <div className="p-4 text-center text-sm text-muted-foreground">Todos os projetos estão abertos.</div>
            )}
          </ScrollArea>
        </PopoverContent>
      </Popover>
    </div>
  );
}
