import path from 'path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

import runtimeErrorOverlay from '@replit/vite-plugin-runtime-error-modal';

const isBuild = process.argv.includes('build');
const rawPort = process.env.PORT;

// PORT só é obrigatório para o dev server (no Replit). Em build (ex.: Vercel)
// ele não existe e não faz diferença.
if (!rawPort && !isBuild) {
  throw new Error(
    'PORT environment variable is required but was not provided.',
  );
}

const port = Number(rawPort ?? 5173);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

// Fora do Replit (Vercel, etc.) o app é servido na raiz do domínio.
const basePath = process.env.BASE_PATH || '/';

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    tailwindcss(),
    runtimeErrorOverlay(),
    ...(process.env.NODE_ENV !== 'production' &&
    process.env.REPL_ID !== undefined
      ? [
          await import('@replit/vite-plugin-cartographer').then((m) =>
            m.cartographer({
              root: path.resolve(import.meta.dirname, '..'),
            }),
          ),
          await import('@replit/vite-plugin-dev-banner').then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  optimizeDeps: {
    // O @ffmpeg/ffmpeg cria seu worker com `new URL("./worker.js",
    // import.meta.url)`. Pré-empacotado, esse caminho aponta para
    // node_modules/.vite/deps/worker.js, que o Vite não gera — o worker dá 404,
    // ninguém responde, e o carregamento do conversor fica pendurado sem erro.
    // Servido da pasta original, o caminho relativo encontra o arquivo de fato.
    // Só afeta o desenvolvimento: no build o Rollup emite o worker como asset.
    exclude: ['@ffmpeg/ffmpeg'],
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      '@assets': path.resolve(
        import.meta.dirname,
        '..',
        '..',
        'attached_assets',
      ),
    },
    dedupe: ['react', 'react-dom'],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist/public'),
    emptyOutDir: true,
  },
  server: {
    port,
    strictPort: true,
    host: '0.0.0.0',
    allowedHosts: true,
    // Em dev o front e a API rodam em portas separadas: encaminhamos /api
    // para o api-server. Em produção os dois ficam no mesmo domínio.
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://localhost:8080',
        changeOrigin: true,
      },
    },
    fs: {
      strict: true,
    },
  },
  preview: {
    port,
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
