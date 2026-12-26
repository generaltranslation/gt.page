import { createFileRoute } from '@tanstack/react-router';

// Keep the workspace mounted when the open draft changes the address.
export const Route = createFileRoute('/_editor/gh/$')({});
