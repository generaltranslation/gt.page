import { createFileRoute } from '@tanstack/react-router'
import { claude } from '../remix/anthropic.server.ts'
export const Route = createFileRoute('/auth/claude')({
  server: { handlers: { POST: ({ request }) => claude(request) } },
})
