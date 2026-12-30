import {
  defineConfig,
  loadEnv,
  type PreviewServer,
  type ViteDevServer,
} from 'vite';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';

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
  plugins: [
    {
      name: 'gt-page-github-oauth',
      apply: 'serve',
      configResolved({ mode, envDir }) {
        // The dev and preview servers use the same runtime variables as
        // production. Keep these out of Vite's client environment.
        const keys = ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'];
        const env = loadEnv(mode, envDir, keys);
        for (const key of keys) {
          if (env[key]) process.env[key] ??= env[key];
        }
      },
    },
    {
      name: 'gt-page-fonts',
      configureServer: fontHeaders,
      configurePreviewServer: fontHeaders,
    },
    tanstackStart(),
    react(),
  ],
  worker: { format: 'es' },
  // Pre-bundle lazy dependencies in development so the first highlighted
  // fence, commit review or rule preview doesn't reload the editing tab.
  optimizeDeps: {
    include: [
      '@jitl/quickjs-wasmfile-release-sync',
      'diff',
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
