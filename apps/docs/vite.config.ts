import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import { compileGuide } from './markdown.ts';

export default defineConfig({
  // Bundle just the Claude icon so the server doesn't load the whole icon set.
  ssr: { noExternal: ['@icons-pack/react-simple-icons'] },
  plugins: [
    {
      name: 'guide-markdown',
      enforce: 'pre',
      load(id) {
        if (!id.endsWith('.md?guide')) return;
        const file = id.split('?')[0]!;
        this.addWatchFile(file);
        const guide = compileGuide(readFileSync(file, 'utf8'));
        const data = JSON.stringify(guide, (key, value) =>
          key === 'position' ? undefined : value
        );
        return 'export default ' + data;
      },
    },
    tanstackStart(),
    react(),
  ],
});
