# Publicar o VIS na Vercel

Este projeto foi preparado para rodar na Vercel: o frontend (Vite/React) vira um site
estático e a API Express vira uma função serverless em `/api`.

O que muda em relação ao Replit:

| Recurso           | Replit                     | Vercel                                        |
| ----------------- | -------------------------- | --------------------------------------------- |
| API               | servidor Express contínuo  | função serverless (`api/index.ts`)             |
| Banco             | Postgres do Replit         | Postgres externo (Neon, Supabase...)           |
| Vídeos/arquivos   | Object Storage do Replit   | bucket compatível com S3 (Cloudflare R2, S3...) |

O código detecta o ambiente sozinho: com `STORAGE_PROVIDER=s3` ele usa o bucket S3;
sem essa variável, continua usando o Object Storage do Replit.

## 1. Banco de dados (Neon)

1. Crie um projeto em <https://neon.tech> e copie a connection string **com pooling**
   (o host contém `-pooler`).
2. Crie as tabelas a partir do schema Drizzle:

   ```bash
   DATABASE_URL="postgresql://..." pnpm --filter @workspace/db run push
   ```

3. Para levar os dados atuais do Replit, faça um dump do banco daqui e restaure no Neon
   (`pg_dump`/`psql`).

## 2. Armazenamento dos vídeos (Cloudflare R2 ou S3)

1. Crie um bucket privado (ex.: `vis-videos`).
2. Gere um par de chaves de acesso (Access Key ID / Secret).
3. **CORS é obrigatório**, porque o navegador envia o arquivo direto para o bucket:

   ```json
   [
     {
       "AllowedOrigins": ["https://SEU-DOMINIO.vercel.app", "http://localhost:5173"],
       "AllowedMethods": ["PUT", "GET", "HEAD"],
       "AllowedHeaders": ["*"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3000
     }
   ]
   ```

4. Os vídeos já enviados no Replit continuam lá; para migrar, baixe-os e copie para o
   bucket mantendo o caminho `uploads/<id>`, ou reenvie pelo estúdio.

## 3. Importar na Vercel

1. Importe o repositório do GitHub em <https://vercel.com/new>.
2. A Vercel lê o `vercel.json` da raiz — não é preciso configurar build nem output:
   - install: `pnpm install --no-frozen-lockfile`
   - build: `BASE_PATH=/ pnpm --filter @workspace/video-studio run build`
   - output: `artifacts/video-studio/dist/public`
   - `/api/*` vai para a função; todo o resto cai no `index.html` (SPA).
3. Em **Settings > Environment Variables**, cadastre (veja `.env.example`):

   ```
   DATABASE_URL
   SESSION_SECRET
   STORAGE_PROVIDER=s3
   S3_BUCKET
   S3_REGION           (R2: auto)
   S3_ENDPOINT         (R2: https://<account_id>.r2.cloudflarestorage.com)
   S3_ACCESS_KEY_ID
   S3_SECRET_ACCESS_KEY
   ```

4. Deploy.

## 4. Rodando localmente (Claude Code)

```bash
pnpm install
cp .env.example .env      # preencha DATABASE_URL e as chaves do bucket

# API (porta 8080)
PORT=8080 pnpm --filter @workspace/api-server run dev

# Frontend (porta 5173) — em outro terminal
PORT=5173 BASE_PATH=/ pnpm --filter @workspace/video-studio run dev
```

Ou, para o comportamento igual ao da Vercel: `vercel dev`.

## Detalhes importantes

- **Limite de 4,5 MB por requisição serverless** não afeta upload de vídeo: o arquivo vai
  direto do navegador para o bucket via URL assinada; a API só emite a URL e confirma.
- **Leitura de arquivos**: em modo S3, `GET /api/storage/objects/*` responde com um
  redirect 302 para uma URL assinada (o bucket entrega o vídeo, não a função).
- **`maxDuration` da função** está em 30s no `vercel.json`; ajuste conforme o plano.
- **Contratos da API** são gerados a partir de `lib/api-spec/openapi.yaml`:
  `pnpm --filter @workspace/api-spec run codegen` após mudar endpoints.
- Este repositório é um monorepo pnpm; a raiz do projeto na Vercel deve ser a raiz do repo.
