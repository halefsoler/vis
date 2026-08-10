import { useState } from "react";
import { Link, useLocation } from "wouter";
import {
  Plus,
  ListVideo,
  MonitorPlay,
  MousePointerClick,
  Home,
  FolderPlus,
  MessageSquare,
  GraduationCap,
  HelpCircle,
} from "lucide-react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { CreateVideoDialog } from "@/components/create-video-dialog";

export function FloatingSidebar() {
  const [location] = useLocation();
  const [creating, setCreating] = useState(false);

  return (
    <div className="fixed left-4 top-1/2 -translate-y-1/2 z-50 flex flex-col items-center py-4 px-2 bg-card/90 backdrop-blur border border-border rounded-full shadow-2xl gap-4 h-[80vh] min-h-[400px]">
      <div className="relative">
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          aria-expanded={creating}
          aria-label="Criar"
          className={`w-11 h-11 rounded-full flex items-center justify-center transition-all shadow-lg shadow-primary/30 ${
            creating
              ? "bg-primary text-primary-foreground rotate-45"
              : "bg-primary text-primary-foreground hover:scale-105"
          }`}
        >
          <Plus className="w-6 h-6" strokeWidth={2.5} />
        </button>

        {creating && (
          <>
            {/* Clique fora fecha o menu sem exigir mira no botão. */}
            <div className="fixed inset-0 z-40" onClick={() => setCreating(false)} />
            <div className="absolute left-full top-0 ml-3 z-50 w-56 rounded-xl border border-border bg-popover shadow-2xl p-1.5 flex flex-col gap-0.5">
              <CreateVideoDialog
                trigger={
                  <button
                    type="button"
                    className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm hover:bg-accent text-left w-full"
                  >
                    <MousePointerClick className="w-4 h-4 text-muted-foreground shrink-0" />
                    Interaction
                  </button>
                }
              />

              <Link
                href="/live"
                onClick={() => setCreating(false)}
                className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm hover:bg-accent"
              >
                <MonitorPlay className="w-4 h-4 text-muted-foreground shrink-0" />
                Live
              </Link>

              <Link
                href="/playlists"
                onClick={() => setCreating(false)}
                className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm hover:bg-accent"
              >
                <ListVideo className="w-4 h-4 text-muted-foreground shrink-0" />
                Playlist
              </Link>

              {/* Pastas ainda não existem no modelo de dados; fica visível e
                  desabilitado para não prometer o que não faz. */}
              <button
                type="button"
                disabled
                className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-muted-foreground/60 cursor-not-allowed text-left"
              >
                <FolderPlus className="w-4 h-4 shrink-0" />
                Folder
                <span className="ml-auto text-[10px] uppercase tracking-wide">Em breve</span>
              </button>
            </div>
          </>
        )}
      </div>

      <div className="w-6 h-px bg-border" />

      <div className="flex-1 flex flex-col items-center gap-3 overflow-y-auto w-full no-scrollbar">
        <NavItem href="/" icon={Home} label="Home" active={location === "/"} />
        <NavItem
          href="/interactions"
          icon={MousePointerClick}
          label="Interactions"
          active={location.startsWith("/interactions")}
        />
        <NavItem
          href="/lives"
          icon={MonitorPlay}
          label="Lives"
          active={location.startsWith("/lives")}
        />
        <NavItem
          href="/playlists"
          icon={ListVideo}
          label="Playlists"
          active={location.startsWith("/playlists")}
        />
      </div>

      <div className="w-6 h-px bg-border" />

      <div className="flex flex-col items-center gap-3">
        <NavItem href="/community" icon={MessageSquare} label="Comunidade" />
        <NavItem href="/learn" icon={GraduationCap} label="Aprender" />
        <NavItem href="/help" icon={HelpCircle} label="Ajuda" />

        <button className="w-10 h-10 rounded-full overflow-hidden mt-2 border border-border hover:border-primary/50 transition-colors">
          <Avatar className="w-full h-full">
            <AvatarFallback className="bg-secondary text-xs">HS</AvatarFallback>
          </Avatar>
        </button>
      </div>
    </div>
  );
}

function NavItem({
  href,
  icon: Icon,
  label,
  active,
}: {
  href: string;
  icon: any;
  label: string;
  active?: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          href={href}
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
            active
              ? "bg-accent text-foreground"
              : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
          }`}
        >
          <Icon className="w-5 h-5" strokeWidth={1.5} />
        </Link>
      </TooltipTrigger>
      <TooltipContent side="right" className="bg-popover border-border text-popover-foreground">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
