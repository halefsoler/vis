import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronUp, Loader2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useUploads } from "@/components/uploads-provider";
import { cn } from "@/lib/utils";

/**
 * Painel flutuante com os envios em segundo plano. Fica fora do fluxo da
 * página para que o usuário continue navegando enquanto o vídeo sobe.
 */
export function UploadsPanel() {
  const { jobs, cancelJob, dismissJob } = useUploads();
  const [collapsed, setCollapsed] = useState(false);
  const [, setLocation] = useLocation();

  const running = jobs.filter(j => j.status === "running");

  // Enviar é caro: avisa antes de fechar a aba com algo em andamento.
  useEffect(() => {
    if (running.length === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running.length]);

  if (jobs.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 w-80 rounded-xl border border-border bg-card shadow-xl shadow-black/20">
      <button
        type="button"
        onClick={() => setCollapsed(c => !c)}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <span className="flex items-center gap-2 text-sm text-foreground">
          {running.length > 0 && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
          {running.length > 0
            ? `Enviando ${running.length} ${running.length === 1 ? "vídeo" : "vídeos"}`
            : "Envios"}
        </span>
        {collapsed ? (
          <ChevronUp className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        )}
      </button>

      {!collapsed && (
        <ul className="max-h-72 space-y-3 overflow-y-auto border-t border-border px-4 py-3">
          {jobs.map(job => (
            <li key={job.id} className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <span className="truncate text-sm text-foreground" title={job.label}>
                  {job.label}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  {job.status === "done" && <CheckCircle2 className="h-4 w-4 text-primary" />}
                  {job.status === "error" && <AlertCircle className="h-4 w-4 text-destructive" />}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-muted-foreground hover:text-foreground"
                    aria-label={job.status === "running" ? "Cancelar envio" : "Remover da lista"}
                    onClick={() =>
                      job.status === "running" ? cancelJob(job.id) : dismissJob(job.id)
                    }
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {job.status === "running" && (
                <Progress
                  value={job.progress === undefined ? 0 : Math.round(job.progress * 100)}
                  className={cn("h-1.5", job.progress === undefined && "animate-pulse")}
                />
              )}

              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "text-xs",
                    job.status === "error" ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {job.error ?? job.step}
                  {job.status === "running" && job.progress !== undefined
                    ? ` ${Math.round(job.progress * 100)}%`
                    : ""}
                </span>
                {job.status === "done" && job.href && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-xs text-primary hover:bg-accent"
                    onClick={() => {
                      setLocation(job.href!);
                      dismissJob(job.id);
                    }}
                  >
                    Abrir
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
