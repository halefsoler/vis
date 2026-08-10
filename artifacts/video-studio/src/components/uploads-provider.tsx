import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

import { UploadAbortedError } from "@/lib/upload";

export type UploadJobStatus = "running" | "done" | "error" | "canceled";

export interface UploadJob {
  id: string;
  /** Nome mostrado na lista (normalmente o título do projeto). */
  label: string;
  status: UploadJobStatus;
  /** 0 a 1 durante o envio do arquivo; indefinido nas etapas sem progresso. */
  progress?: number;
  /** Etapa atual, ex.: "Enviando vídeo...". */
  step: string;
  error?: string;
  /** Rota para abrir o resultado quando o trabalho termina. */
  href?: string;
}

/** O que a tarefa recebe para reportar andamento e obedecer ao cancelamento. */
export interface UploadJobContext {
  setStep: (step: string) => void;
  setProgress: (fraction: number | undefined) => void;
  signal: AbortSignal;
}

interface UploadsContextValue {
  jobs: UploadJob[];
  /**
   * Enfileira um trabalho que roda em segundo plano. O `run` devolve
   * opcionalmente a rota do resultado, usada no botão "Abrir".
   */
  startJob: (label: string, run: (ctx: UploadJobContext) => Promise<string | void>) => string;
  cancelJob: (id: string) => void;
  dismissJob: (id: string) => void;
}

const UploadsContext = createContext<UploadsContextValue | null>(null);

export function useUploads(): UploadsContextValue {
  const ctx = useContext(UploadsContext);
  if (!ctx) throw new Error("useUploads precisa estar dentro de <UploadsProvider>.");
  return ctx;
}

export function UploadsProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<UploadJob[]>([]);
  const controllers = useRef(new Map<string, AbortController>());

  const patch = useCallback((id: string, changes: Partial<UploadJob>) => {
    setJobs(prev => prev.map(j => (j.id === id ? { ...j, ...changes } : j)));
  }, []);

  const startJob = useCallback<UploadsContextValue["startJob"]>(
    (label, run) => {
      const id = crypto.randomUUID();
      const controller = new AbortController();
      controllers.current.set(id, controller);
      setJobs(prev => [...prev, { id, label, status: "running", step: "Preparando..." }]);

      void (async () => {
        try {
          const href = await run({
            setStep: step => patch(id, { step }),
            setProgress: progress => patch(id, { progress }),
            signal: controller.signal,
          });
          patch(id, {
            status: "done",
            step: "Concluído",
            progress: 1,
            ...(typeof href === "string" ? { href } : {}),
          });
        } catch (err) {
          const aborted =
            err instanceof UploadAbortedError ||
            (err instanceof DOMException && err.name === "AbortError");
          patch(id, {
            status: aborted ? "canceled" : "error",
            step: aborted ? "Cancelado" : "Falhou",
            ...(aborted
              ? {}
              : { error: err instanceof Error ? err.message : "Erro ao enviar." }),
          });
        } finally {
          controllers.current.delete(id);
        }
      })();

      return id;
    },
    [patch],
  );

  const cancelJob = useCallback((id: string) => {
    controllers.current.get(id)?.abort();
  }, []);

  const dismissJob = useCallback((id: string) => {
    controllers.current.get(id)?.abort();
    controllers.current.delete(id);
    setJobs(prev => prev.filter(j => j.id !== id));
  }, []);

  const value = useMemo(
    () => ({ jobs, startJob, cancelJob, dismissJob }),
    [jobs, startJob, cancelJob, dismissJob],
  );

  return <UploadsContext.Provider value={value}>{children}</UploadsContext.Provider>;
}
