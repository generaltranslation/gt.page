import { createFileRoute } from '@tanstack/react-router';
import { toolBridge } from '../remix/tools.server.ts';
export const Route = createFileRoute('/auth/tools')({
  server: { handlers: { POST: ({ request }) => toolBridge.manage(request) } },
});
