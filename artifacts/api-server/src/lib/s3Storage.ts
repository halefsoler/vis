import { randomUUID } from 'crypto';
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import { ObjectNotFoundError } from './objectStorage';

/**
 * Armazenamento compatível com S3 (AWS S3, Cloudflare R2, Supabase Storage,
 * MinIO...). Usado quando STORAGE_PROVIDER=s3 — por exemplo, na Vercel, onde o
 * Object Storage do Replit não existe.
 *
 * O fluxo é o mesmo do provedor do Replit: o cliente pede uma URL assinada,
 * envia o arquivo direto para o bucket e depois chama /finalize.
 */

export function isS3Storage(): boolean {
  return (process.env['STORAGE_PROVIDER'] || '').toLowerCase() === 's3';
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} is required when STORAGE_PROVIDER=s3. See VERCEL.md for the full list.`,
    );
  }
  return value;
}

let cachedClient: S3Client | null = null;

function client(): S3Client {
  if (cachedClient) return cachedClient;
  cachedClient = new S3Client({
    region: process.env['S3_REGION'] || 'auto',
    endpoint: process.env['S3_ENDPOINT'] || undefined,
    // R2/MinIO/Supabase exigem path-style; AWS S3 aceita ambos.
    forcePathStyle: process.env['S3_FORCE_PATH_STYLE'] !== 'false',
    credentials: {
      accessKeyId: requireEnv('S3_ACCESS_KEY_ID'),
      secretAccessKey: requireEnv('S3_SECRET_ACCESS_KEY'),
    },
  });
  return cachedClient;
}

function bucket(): string {
  return requireEnv('S3_BUCKET');
}

/** `/objects/uploads/<id>` -> `uploads/<id>` (chave dentro do bucket). */
function objectPathToKey(objectPath: string): string {
  if (!objectPath.startsWith('/objects/')) {
    throw new ObjectNotFoundError();
  }
  const key = objectPath.slice('/objects/'.length);
  if (!key) throw new ObjectNotFoundError();
  const prefix = process.env['S3_PREFIX'];
  return prefix ? `${prefix.replace(/\/$/, '')}/${key}` : key;
}

export async function s3GetUpload(): Promise<{
  uploadURL: string;
  objectPath: string;
}> {
  const objectId = randomUUID();
  const objectPath = `/objects/uploads/${objectId}`;
  const uploadURL = await getSignedUrl(
    client(),
    new PutObjectCommand({ Bucket: bucket(), Key: objectPathToKey(objectPath) }),
    { expiresIn: 900 },
  );
  return { uploadURL, objectPath };
}

/**
 * Marcador de "objeto publicado". Equivale à ACL do Object Storage do Replit:
 * só objetos finalizados podem ser lidos. Um objeto minúsculo ao lado da chave
 * funciona em qualquer provedor compatível com S3 (R2, S3, Supabase, MinIO),
 * ao contrário de tagging, que nem todos suportam.
 */
function aclMarkerKey(key: string): string {
  return `${key}.public.json`;
}

async function exists(key: string): Promise<boolean> {
  try {
    await client().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
    return true;
  } catch {
    return false;
  }
}

/** Confirma que o upload chegou e o marca como publicado. */
export async function s3Finalize(objectPath: string): Promise<string> {
  const key = objectPathToKey(objectPath);
  if (!(await exists(key))) {
    throw new ObjectNotFoundError();
  }
  await client().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: aclMarkerKey(key),
      Body: JSON.stringify({ visibility: 'public', owner: 'video-studio' }),
      ContentType: 'application/json',
    }),
  );
  return objectPath;
}

/**
 * URL assinada de leitura, para redirecionar o navegador direto ao bucket.
 * Objetos que nunca passaram pelo /finalize permanecem inacessíveis.
 */
export async function s3SignedReadUrl(
  objectPath: string,
  ttlSec = 3600,
): Promise<string> {
  const key = objectPathToKey(objectPath);
  // Nunca assinar o próprio marcador
  if (key.endsWith('.public.json')) {
    throw new ObjectNotFoundError();
  }
  if (!(await exists(aclMarkerKey(key)))) {
    throw new ObjectNotFoundError();
  }
  return getSignedUrl(
    client(),
    new GetObjectCommand({ Bucket: bucket(), Key: key }),
    { expiresIn: ttlSec },
  );
}
