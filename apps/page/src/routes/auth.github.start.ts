import { createFileRoute } from '@tanstack/react-router';
import { githubStart } from '../library/githubAuth.server.ts';

export const Route = createFileRoute('/auth/github/start')({
  server: { handlers: { POST: ({ request }) => githubStart(request) } },
});
