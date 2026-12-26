import { createFileRoute, useLocation } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { Workspace } from '../workspace/Workspace';
import { OpeningWorkspace } from '../workspace/WorkspaceShell';
const DesktopPage = lazy(async () => ({
  default: (await import('../workspace/DesktopPage')).DesktopPage,
}));
function useEditorMode() {
  const search = useLocation({ select: (location) => location.searchStr });
  const query = new URLSearchParams(search);
  if (query.has('safe')) return 'safe';
  return query.get('agent') === 'chatgpt' ? 'desktop' : 'editor';
}
function OpeningRoute() {
  const mode = useEditorMode();
  return mode === 'desktop' ? null : (
    <OpeningWorkspace safe={mode === 'safe'} />
  );
}
function EditorRoute() {
  if (useEditorMode() === 'desktop')
    return (
      <Suspense fallback={null}>
        <DesktopPage />
      </Suspense>
    );
  return <Workspace />;
}
export const Route = createFileRoute('/')({
  ssr: false,
  pendingComponent: OpeningRoute,
  pendingMinMs: 0,
  component: EditorRoute,
});
