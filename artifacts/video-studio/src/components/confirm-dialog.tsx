import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Destrutivo pinta o botão de confirmar em vermelho. */
  destructive?: boolean;
  /**
   * Liga a caixa "não perguntar de novo". Uma vez marcada, confirmações com
   * esta mesma chave passam direto. As chaves ficam no navegador do usuário.
   */
  rememberKey?: string;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

const STORAGE_PREFIX = "vis-skip-confirm:";

function isSkipped(key?: string) {
  if (!key) return false;
  try {
    return localStorage.getItem(STORAGE_PREFIX + key) === "true";
  } catch {
    return false;
  }
}

function rememberSkip(key: string) {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, "true");
  } catch {
    // Sem localStorage (navegação privada) a preferência só não persiste.
  }
}

/** Reabilita todas as confirmações que o usuário mandou não mostrar de novo. */
export function resetConfirmPreferences() {
  try {
    Object.keys(localStorage)
      .filter(k => k.startsWith(STORAGE_PREFIX))
      .forEach(k => localStorage.removeItem(k));
  } catch {
    // ignora
  }
}

/** Substitui o confirm() do navegador por um diálogo do próprio app. */
export function useConfirm(): ConfirmFn {
  const fn = useContext(ConfirmContext);
  if (!fn) throw new Error("useConfirm precisa estar dentro de <ConfirmProvider>.");
  return fn;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [dontAskAgain, setDontAskAgain] = useState(false);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>(opts => {
    if (isSkipped(opts.rememberKey)) return Promise.resolve(true);
    setOptions(opts);
    setDontAskAgain(false);
    setOpen(true);
    return new Promise<boolean>(resolve => {
      resolver.current = resolve;
    });
  }, []);

  const settle = (result: boolean) => {
    if (result && dontAskAgain && options?.rememberKey) {
      rememberSkip(options.rememberKey);
    }
    setOpen(false);
    resolver.current?.(result);
    resolver.current = null;
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <AlertDialog
        open={open}
        onOpenChange={next => {
          // Fechar por Esc ou clique fora equivale a cancelar.
          if (!next) settle(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{options?.title}</AlertDialogTitle>
            {options?.description && (
              <AlertDialogDescription>{options.description}</AlertDialogDescription>
            )}
          </AlertDialogHeader>

          {options?.rememberKey && (
            <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
              <Checkbox
                checked={dontAskAgain}
                onCheckedChange={v => setDontAskAgain(v === true)}
              />
              Não perguntar novamente
            </label>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => settle(false)}>
              {options?.cancelLabel || "Cancelar"}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => settle(true)}
              className={
                options?.destructive
                  ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  : undefined
              }
            >
              {options?.confirmLabel || "Confirmar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmContext.Provider>
  );
}
