const STORAGE_BASE = "/api/storage";

export interface UploadOptions {
  /** Progresso de 0 a 1 durante o PUT no bucket. */
  onProgress?: (fraction: number) => void;
  /** Permite cancelar o envio em andamento. */
  signal?: AbortSignal;
}

export class UploadAbortedError extends Error {
  constructor() {
    super("Envio cancelado.");
    this.name = "UploadAbortedError";
  }
}

/**
 * Envia o blob para o bucket com XMLHttpRequest — diferente de fetch, ele
 * reporta progresso de upload, que é o que alimenta a barra na interface.
 */
function putWithProgress(
  uploadURL: string,
  blob: Blob,
  contentType: string,
  { onProgress, signal }: UploadOptions,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new UploadAbortedError());
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadURL, true);
    xhr.setRequestHeader("Content-Type", contentType);

    const onAbort = () => xhr.abort();
    signal?.addEventListener("abort", onAbort);
    const cleanup = () => signal?.removeEventListener("abort", onAbort);

    xhr.upload.onprogress = e => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error("Falha ao enviar o arquivo."));
    };
    xhr.onerror = () => {
      cleanup();
      reject(new Error("Falha ao enviar o arquivo."));
    };
    xhr.onabort = () => {
      cleanup();
      reject(new UploadAbortedError());
    };
    xhr.send(blob);
  });
}

/** Uploads a blob via the presigned-URL flow; returns the serving URL. */
export async function uploadBlob(
  blob: Blob,
  name: string,
  contentType: string,
  options: UploadOptions = {},
): Promise<string> {
  const res = await fetch(`${STORAGE_BASE}/uploads/request-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, size: blob.size, contentType }),
    signal: options.signal,
  });
  if (!res.ok) throw new Error("Falha ao solicitar URL de upload.");
  const { uploadURL, objectPath } = await res.json();
  await putWithProgress(uploadURL, blob, contentType, options);
  // Finalize: marks the object as publicly readable so it can be served/played.
  const fin = await fetch(`${STORAGE_BASE}/uploads/finalize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ objectPath }),
    signal: options.signal,
  });
  if (!fin.ok) throw new Error("Falha ao finalizar o envio.");
  return `${STORAGE_BASE}${objectPath}`;
}
