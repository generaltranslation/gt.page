import { createFileRoute } from '@tanstack/react-router';
import { toolBridge } from '../remix/tools.server.ts';
const serve = ({ request }: { request: Request }) => toolBridge.mcp(request);
export const Route = createFileRoute('/mcp')({
  server: { handlers: { GET: serve, POST: serve, DELETE: serve } },
});
