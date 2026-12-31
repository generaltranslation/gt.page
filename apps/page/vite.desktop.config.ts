import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { graderMetadata } from './scripts/graderMetadata.ts';

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url));

// A static build of the same workspace. The packaged app doesn't boot a
// router, a dev server, the web server bundle or any sign-in code at startup.
export default defineConfig({
  root: path('./desktop'),
  publicDir: path('./public'),
  envDir: path('.'),
  define: {
    ...graderMetadata,
    'import.meta.env.GT_PAGE_DESKTOP': JSON.stringify('true'),
  },
  plugins: [react()],
  worker: { format: 'es' },
  build: {
    target: 'esnext',
    outDir: path('../desktop/dist/renderer'),
    emptyOutDir: true,
    modulePreload: { polyfill: false },
    rolldownOptions: {
      input: ['index', 'google'].map((name) =>
        path('./desktop/' + name + '.html')
      ),
    },
  },
});
