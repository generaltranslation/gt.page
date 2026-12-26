import { createFileRoute } from '@tanstack/react-router';
import { chatGPT } from '../remix/chatgpt.server.ts';
export const Route = createFileRoute('/auth/callback')({
  server: { handlers: { GET: ({ request }) => chatGPT(request) } },
});
