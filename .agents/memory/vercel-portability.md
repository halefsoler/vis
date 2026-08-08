---
name: Rodar o projeto fora do Replit (Vercel / local)
description: Decisões de portabilidade — provedor de storage por env, base path do Vite e pool de Postgres em serverless.
---

O projeto roda tanto no Replit quanto em hospedagem serverless. Regra: nada de fork do código;
o ambiente é escolhido por variável de ambiente, com o comportamento do Replit como padrão.

- **Storage**: fora do Replit usamos um bucket compatível com S3, não Vercel Blob.
  **Why:** o fluxo existente (pedir URL → PUT direto do navegador → finalize) mapeia 1:1 em
  presigned PUT; o Blob não oferece PUT assinado e obrigaria a reescrever o cliente.
  A ACL do Replit é replicada por um objeto-marcador ao lado da chave — tagging não é
  suportado por todos os provedores, e sem marcador qualquer upload não finalizado vazaria.
- **Vite**: `PORT` só vale para o dev server; exigir `PORT`/`BASE_PATH` no config quebra
  qualquer build fora do Replit (CI, Vercel).
- **Postgres serverless**: pool com uma conexão por instância.
  **Why:** cada invocação cria seu próprio pool e o limite de conexões estoura rápido.

**How to apply:** ao adicionar qualquer dependência específica do Replit (sidecar, sockets
persistentes, disco local), esconda atrás da mesma chave de ambiente e documente em `VERCEL.md`.
