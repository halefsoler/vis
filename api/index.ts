/**
 * Entrada serverless da Vercel.
 *
 * A Vercel transforma cada arquivo em /api numa função. Aqui simplesmente
 * reaproveitamos o mesmo app Express usado no Replit — todas as rotas ficam
 * sob /api (ver vercel.json).
 */
import app from '../artifacts/api-server/src/app';

export default app;

export const config = {
  // Uploads vão direto para o bucket via URL assinada, então o corpo das
  // requisições aqui é pequeno; ainda assim liberamos um limite folgado.
  api: { bodyParser: { sizeLimit: '4mb' } },
};
