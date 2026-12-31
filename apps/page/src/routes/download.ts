import { createFileRoute } from '@tanstack/react-router';
import { download } from '../library/download.server.ts';

export const Route = createFileRoute('/download')({
  server: { handlers: { GET: ({ request }) => download(request) } },
});
