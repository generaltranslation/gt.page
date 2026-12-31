import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import { nitro } from 'nitro/vite';
import { graderMetadata } from './scripts/graderMetadata.ts';

const fonts = new Set(
  readdirSync(new URL('./public/fonts/', import.meta.url))
    .filter((file) => file.endsWith('.woff2'))
    .map((file) => '/fonts/' + file)
);

function fontHeaders(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((req, res, next) => {
    if (req.url && fonts.has(req.url)) {
      // The isolated editor requests fonts from an opaque origin.
      res.setHeader('Access-Control-Allow-Origin', '*');
      // WebKit sends Origin on the preload but can omit it on the CSS request.
      if (res.getHeader('Vary') === 'Origin') res.removeHeader('Vary');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
    next();
  });
}

export default defineConfig({
  define: graderMetadata,
  plugins: [
    {
      name: 'gt-page-fonts',
      configureServer: fontHeaders,
      configurePreviewServer: fontHeaders,
    },
    tanstackStart(),
    process.env.VERCEL === '1' && nitro({ preset: 'vercel' }),
    react(),
  ],
  worker: { format: 'es' },
  // Pre-bundle lazy dependencies in development so the first highlighted
  // fence or rule preview doesn't reload the editing tab.
  optimizeDeps: {
    include: [
      '@jitl/quickjs-wasmfile-release-sync',
      'quickjs-emscripten-core',
      'shiki/core',
      'shiki/engine/oniguruma',
      'shiki/langs',
      'shiki/themes/github-dark.mjs',
      'shiki/themes/github-light.mjs',
      'sucrase',
      'yaml',
    ],
  },
  server: {
    fs: {
      allow: [
        fileURLToPath(new URL('.', import.meta.url)),
        fileURLToPath(new URL('.', import.meta.resolve('gt-grader'))),
      ],
    },
  },
});
