/**
 * Entrada serverless da Vercel.
 *
 * Este arquivo é JavaScript de propósito. A plataforma compila o que encontra
 * em /api com as regras dela — moduleResolution node16, sem interop de
 * CommonJS — que não são as do monorepo, e o build falhava antes de rodar.
 * Entregando JavaScript já pronto, ela não tem o que compilar.
 *
 * O Express fica em `dist/app.mjs`, gerado pelo esbuild do próprio api-server
 * durante o comando de build (ver vercel.json). É o mesmo empacotamento usado
 * localmente, então não há um segundo caminho de compilação para divergir.
 */
export { default } from "../artifacts/api-server/dist/app.mjs";
