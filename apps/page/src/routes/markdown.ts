import { createFileRoute } from '@tanstack/react-router';
import { downloadMarkdown } from '../library/markdownDownload.server.ts';

export const Route = createFileRoute('/markdown')({
  server: { handlers: { POST: ({ request }) => downloadMarkdown(request) } },
});
