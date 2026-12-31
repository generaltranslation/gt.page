import {
  createFileRoute,
  useLocation,
  useNavigate,
} from '@tanstack/react-router';
import { useCallback } from 'react';
import { Workspace } from '../workspace/Workspace';
import { OpeningWorkspace } from '../workspace/WorkspaceShell';

function OpeningRoute() {
  const search = useLocation({ select: (location) => location.searchStr });
  return <OpeningWorkspace safe={new URLSearchParams(search).has('safe')} />;
}

function EditorRoute() {
  const navigate = useNavigate();
  const replaceAddress = useCallback(
    (href: string) => navigate({ href, replace: true, resetScroll: false }),
    [navigate]
  );
  return <Workspace replaceAddress={replaceAddress} />;
}

export const Route = createFileRoute('/_editor')({
  ssr: false,
  pendingComponent: OpeningRoute,
  pendingMinMs: 0,
  component: EditorRoute,
});
