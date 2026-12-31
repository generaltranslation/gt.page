import { createFileRoute } from '@tanstack/react-router';
import { updateAsset } from '../library/download.server.ts';

export const Route = createFileRoute('/updates/$asset')({
  server: { handlers: { GET: ({ params }) => updateAsset(params.asset) } },
});
