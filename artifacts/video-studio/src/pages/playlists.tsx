import { FloatingSidebar } from "@/components/floating-sidebar";
import { ThemeToggle } from "@/components/theme-toggle";
import { ProfileDialog } from "@/components/editor/profile-dialog";
import { PlaylistsSection } from "@/components/playlists/playlists-section";

/** Playlists ganharam página própria, saindo do rodapé da home. */
export default function Playlists() {
  return (
    <div className="min-h-screen bg-background text-foreground dotted-bg font-sans">
      <FloatingSidebar />

      <main className="pl-24 pr-8 py-12 max-w-7xl mx-auto">
        <header className="mb-12 flex flex-wrap justify-between items-end gap-4">
          <div>
            <h1 className="text-4xl font-light tracking-tight mb-2">Playlists</h1>
            <p className="text-muted-foreground text-lg">
              Sequências de vídeos para compartilhar como uma coisa só.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <ProfileDialog triggerClassName="w-9 h-9 rounded-full flex items-center justify-center transition-colors text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" />
            <ThemeToggle />
          </div>
        </header>

        <PlaylistsSection />
      </main>
    </div>
  );
}
