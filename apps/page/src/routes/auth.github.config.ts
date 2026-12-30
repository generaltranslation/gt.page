import { createFileRoute } from '@tanstack/react-router';
import { githubConfig } from '../library/githubAuth.server.ts';

export const Route = createFileRoute('/auth/github/config')({
  server: { handlers: { GET: ({ request }) => githubConfig(request) } },
});
