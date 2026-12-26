import { createFileRoute } from '@tanstack/react-router';
import { chatGPT } from '../remix/chatgpt.server.ts';
export const Route = createFileRoute('/auth/chatgpt')({
  server: { handlers: { POST: ({ request }) => chatGPT(request) } },
});
