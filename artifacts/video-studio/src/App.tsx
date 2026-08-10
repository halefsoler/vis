import { useEffect, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { ThemeProvider } from '@/components/theme-provider';
import { CursorProvider } from '@/components/cursor-provider';
import { UploadsProvider } from '@/components/uploads-provider';
import { UploadsPanel } from '@/components/uploads-panel';
import { ConfirmProvider } from '@/components/confirm-dialog';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import Home from '@/pages/home';
import Editor from '@/pages/editor';
import LeadsPage from '@/pages/leads';
import Watch from '@/pages/watch';
import PlaylistPage from '@/pages/playlist';
import LivePage from '@/pages/live';
import LivesPage from '@/pages/lives';
import InteractionsPage from '@/pages/interactions';
import PlaylistsPage from '@/pages/playlists';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

function Router() {
  return (
    <RoutedErrorBoundary>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/live" component={LivePage} />
        <Route path="/interactions" component={InteractionsPage} />
        <Route path="/lives" component={LivesPage} />
        <Route path="/playlists" component={PlaylistsPage} />
        <Route path="/editor/:id/leads" component={LeadsPage} />
        <Route path="/editor/:id" component={Editor} />
        <Route path="/watch/:id" component={Watch} />
        <Route path="/playlist/:id" component={PlaylistPage} />
        <Route component={NotFound} />
      </Switch>
    </RoutedErrorBoundary>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

/** Ativa o ponteiro customizado apenas no estúdio (o player público usa o cursor nativo). */
function CursorScope() {
  const [location] = useLocation();
  useEffect(() => {
    const isStudio = !location.startsWith('/watch');
    document.documentElement.classList.toggle('vis-cursor', isStudio);
  }, [location]);
  return null;
}

// hint: Logic changed on both sides. Requires understanding intent of each change.
function App() {
  return (
    <ThemeProvider defaultTheme="dark" storageKey="vis-theme">
      <CursorProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
            <ConfirmProvider>
              <UploadsProvider>
                <CursorScope />
                <Router />
                <UploadsPanel />
              </UploadsProvider>
            </ConfirmProvider>
          </WouterRouter>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
      </CursorProvider>
    </ThemeProvider>
  );
}

export default App;
