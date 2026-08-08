const STORAGE_BASE = "/api/storage";

/** Uploads a blob via the presigned-URL flow; returns the serving URL. */
export async function uploadBlob(blob: Blob, name: string, contentType: string): Promise<string> {
  const res = await fetch(`${STORAGE_BASE}/uploads/request-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, size: blob.size, contentType }),
  });
  if (!res.ok) throw new Error("Falha ao solicitar URL de upload.");
  const { uploadURL, objectPath } = await res.json();
  const put = await fetch(uploadURL, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: blob,
  });
  if (!put.ok) throw new Error("Falha ao enviar o arquivo.");
  // Finalize: marks the object as publicly readable so it can be served/played.
  const fin = await fetch(`${STORAGE_BASE}/uploads/finalize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ objectPath }),
  });
  if (!fin.ok) throw new Error("Falha ao finalizar o envio.");
  return `${STORAGE_BASE}${objectPath}`;
}
