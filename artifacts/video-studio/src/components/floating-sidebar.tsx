import { Link, useLocation } from "wouter";
import { Plus, Folder, LayoutGrid, Search, MessageSquare, GraduationCap, HelpCircle, ArrowLeft } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

export function FloatingSidebar() {
  const [location] = useLocation();

  return (
    <div className="fixed left-4 top-1/2 -translate-y-1/2 z-50 flex flex-col items-center py-4 px-2 bg-card/90 backdrop-blur border border-border rounded-full shadow-2xl gap-4 h-[80vh] min-h-[400px]">
      <Tooltip>
        <TooltipTrigger asChild>
          <Link href="/" className="w-10 h-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:scale-105 transition-transform shadow-lg shadow-primary/20">
            <Plus className="w-5 h-5" />
          </Link>
        </TooltipTrigger>
        <TooltipContent side="right">Novo Projeto</TooltipContent>
      </Tooltip>

      <div className="w-6 h-px bg-border" />

      <div className="flex-1 flex flex-col items-center gap-3 overflow-y-auto w-full no-scrollbar">
        <NavItem href="/" icon={Folder} label="Projetos" active={location === "/"} />
        <NavItem href="/templates" icon={LayoutGrid} label="Templates (Em breve)" />
        <NavItem href="/search" icon={Search} label="Buscar" />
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

function NavItem({ href, icon: Icon, label, active }: { href: string, icon: any, label: string, active?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link href={href} className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${active ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'}`}>
          <Icon className="w-5 h-5" strokeWidth={1.5} />
        </Link>
      </TooltipTrigger>
      <TooltipContent side="right" className="bg-popover border-border text-popover-foreground">{label}</TooltipContent>
    </Tooltip>
  );
}
