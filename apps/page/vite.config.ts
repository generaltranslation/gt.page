import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite';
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
      name: 'gt-page-fonts',
      configureServer: fontHeaders,
      configurePreviewServer: fontHeaders,
    },
    tanstackStart(),
    react(),
  ],
  worker: { format: 'es' },
  // The rule worker is discovered only after a tool call. Resolve its packages
  // at dev startup so Vite doesn't reload the tab and lose that first preview.
  optimizeDeps: {
    include: [
      '@jitl/quickjs-wasmfile-release-sync',
      'quickjs-emscripten-core',
      'sucrase',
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
