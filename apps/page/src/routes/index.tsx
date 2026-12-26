import { createFileRoute } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { Workspace } from '../workspace/Workspace';
const DesktopPage = lazy(async () => ({
  default: (await import('../workspace/DesktopPage')).DesktopPage,
}));
function EditorRoute() {
  const query = new URLSearchParams(location.search);
  if (!query.has('safe') && query.get('agent') === 'chatgpt')
    return (
      <Suspense fallback={null}>
        <DesktopPage />
      </Suspense>
    );
  return <Workspace />;
}
export const Route = createFileRoute('/')({
  ssr: false,
  component: EditorRoute,
});
