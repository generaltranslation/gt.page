import { createFileRoute } from '@tanstack/react-router';

// The router keeps the embedded HTTPS scheme out of route matching.
export const Route = createFileRoute('/_editor/https/$')({});
