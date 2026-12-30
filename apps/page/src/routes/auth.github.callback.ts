import { createFileRoute } from '@tanstack/react-router';
import {
  githubCallback,
  githubExchange,
} from '../library/githubAuth.server.ts';

export const Route = createFileRoute('/auth/github/callback')({
  server: {
    handlers: {
      GET: () => githubCallback(),
      POST: ({ request }) => githubExchange(request),
    },
  },
});
