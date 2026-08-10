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

## Usando só o Supabase (banco + arquivos)

Dá para guardar tudo no Supabase: o Postgres dele é o banco, e o Supabase Storage é
compatível com S3, então o mesmo adaptador do projeto funciona.

1. **Banco** — em _Project Settings > Database > Connection string_, use a string do
   **Connection pooler** (porta `6543`):

   ```
   DATABASE_URL=postgresql://postgres.<ref>:<senha>@aws-0-<regiao>.pooler.supabase.com:6543/postgres?sslmode=require
   ```

   Crie as tabelas com `DATABASE_URL="..." pnpm --filter @workspace/db run push`.

2. **Arquivos** — crie um bucket **privado** (ex.: `vis-videos`) em _Storage_ e gere um par
   de chaves S3 em _Storage > Settings > S3 access keys_:

   ```
   STORAGE_PROVIDER=s3
   S3_BUCKET=vis-videos
   S3_REGION=<a região do projeto, ex.: sa-east-1>
   S3_ENDPOINT=https://<ref>.storage.supabase.co/storage/v1/s3
   S3_ACCESS_KEY_ID=<access key>
   S3_SECRET_ACCESS_KEY=<secret>
   ```

3. **CORS** — em _Storage > Settings_, libere `PUT`, `GET` e `HEAD` para o domínio da Vercel
   e para `http://localhost:5173` (o navegador envia o vídeo direto para o bucket).

Feito isso, pule para o passo 3 (importar na Vercel). As seções abaixo descrevem as
alternativas (Neon para o banco, R2/S3 para os arquivos).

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
   - install: `pnpm install --no-frozen-lockfile` seguido do build do api-server
   - build: `BASE_PATH=/ pnpm --filter @workspace/video-studio run build`
   - output: `artifacts/video-studio/dist/public`
   - `/api/*` vai para a função; todo o resto cai no `index.html` (SPA).

   O api-server é empacotado no passo de instalação, e não no de build, porque
   a função em `api/index.mjs` importa o `dist/app.mjs` gerado por ele: o passo
   de instalação é o único que roda com certeza antes de a função ser montada.

   A função é `.mjs`, JavaScript puro, de propósito. A Vercel compila arquivos
   TypeScript em `/api` com as regras dela — `moduleResolution: node16`, sem
   interop de CommonJS — ignorando o `tsconfig` do monorepo, e o build falha em
   erros de extensão de import e de tipos do express e do pino-http. Entregando
   JavaScript já empacotado pelo esbuild, não há o que ela compile.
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
