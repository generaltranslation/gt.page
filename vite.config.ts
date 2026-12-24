import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import { localAssistant } from './src/remix/assistant.server.ts'
export default defineConfig({
  plugins: [localAssistant(), tanstackStart(), react()],
  worker: { format: 'es' },
  server: {
    fs: {
      allow: [
        fileURLToPath(new URL('.', import.meta.url)),
        fileURLToPath(new URL('../gt-grader/dist', import.meta.url)),
      ],
    },
  },
})
