import {
  useEffect,
  useLayoutEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import { UserError, userMessage } from '../editor/locale';
import type { GitHubEdit } from '../library/githubSync';
import {
  belongsTo,
  loadWorkspace,
  saveWorkspace,
  syncErrors,
  type GitHubWorkspace,
} from '../library/githubWorkspace';
import type { PageDocument } from '../library/storage';
import { gitSync as t } from './messages.en-US';
import { useUnloadGuard } from './saveStatus';

export function useGitHubSync(
  docs: readonly PageDocument[],
  blocked: boolean,
  acknowledge: (edits: readonly GitHubEdit[]) => void
) {
  const [workspace, setWorkspace] = useState<GitHubWorkspace>();
  const [showProject, setShowProject] = useState(false);
  const [paths, setPaths] = useState<readonly string[]>();
  const [pushing, setPushing] = useState(false);
  const [error, setError] = useState('');
  const [last, setLast] = useState<Date>();
  const active = useRef<AbortController>(undefined);
  useUnloadGuard(pushing);
  const pending =
    !!workspace &&
    docs.some((doc) => doc.githubDirty && belongsTo(doc, workspace));

  function change(next?: GitHubWorkspace) {
    active.current?.abort();
    active.current = undefined;
    setPushing(false);
    setWorkspace(next);
    setShowProject(!!next?.project);
    setPaths(undefined);
    setError('');
    setLast(undefined);
  }
  const complete = useRef(acknowledge);
  useLayoutEffect(() => {
    complete.current = acknowledge;
  }, [acknowledge]);
  useEffect(() => () => active.current?.abort(), []);

  async function send(message: string, reviewed?: readonly GitHubEdit[]) {
    if (!workspace || active.current) throw new UserError(syncErrors.target);
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    setPushing(true);
    setError('');
    try {
      const { editsFor, pushEdits } = await import('../library/githubSync');
      const unchanged: GitHubEdit[] = [];
      const edits = reviewed ?? (await editsFor(workspace, docs, unchanged));
      signal.throwIfAborted();
      if (unchanged.length) complete.current(unchanged);
      if (!edits.length) return '';
      const sha = await pushEdits(workspace, edits, message, !reviewed, signal);
      signal.throwIfAborted();
      complete.current(edits);
      if (workspace.base) {
        const next = { ...workspace, base: undefined };
        setWorkspace(next);
        // The remote commit has already landed. A preference failure must not
        // lead the review dialog to ask the writer to push the same work twice.
        try {
          saveWorkspace(next);
        } catch {
          setError(syncErrors.storage);
        }
      }
      if (sha) setLast(new Date());
      return sha;
    } catch (reason) {
      if (!signal.aborted) setError(userMessage(reason, syncErrors.failed));
      throw reason;
    } finally {
      if (active.current === controller) {
        active.current = undefined;
        setPushing(false);
      }
    }
  }

  // Use a fixed cadence, independent of typing, document switches and the
  // active file. Do not flush when closing, disconnecting or changing targets.
  const tick = useEffectEvent(() => {
    if (
      !pending ||
      active.current ||
      blocked ||
      !workspace.interval ||
      workspace.pull
    )
      return;
    void send(t.autoMessage).catch(() => {}); // The sidebar retains the failure.
  });
  useEffect(() => {
    if (!workspace?.interval || workspace.pull) return;
    const timer = window.setInterval(tick, workspace.interval * 60_000);
    return () => window.clearInterval(timer);
  }, [workspace]);
  return {
    workspace,
    showProject,
    setShowProject,
    paths,
    setPaths,
    pending,
    pushing,
    error,
    last,
    connect: (login?: string) => {
      const next = login ? loadWorkspace(login) : undefined;
      change(next);
      return next;
    },
    published: (number: number) => {
      if (!workspace?.project) return;
      const next = { ...workspace, base: undefined, published: number };
      setWorkspace(next);
      try {
        saveWorkspace(next);
      } catch {
        setError(syncErrors.storage);
      }
    },
    select: (next: GitHubWorkspace) => {
      saveWorkspace(next);
      change(next);
    },
    push: (edits: readonly GitHubEdit[], message: string) =>
      send(message, edits),
    clear: () => setError(''),
  };
}
export type GitHubSync = ReturnType<typeof useGitHubSync>;

export function gitHubSaveStatus(doc: PageDocument, sync: GitHubSync) {
  const target = doc.githubTarget;
  if (!target) return;
  const destination = [target.repo, target.branch, target.path].join(' · ');
  if (!belongsTo(doc, sync.workspace)) return { destination, saved: t.local };
  if (!doc.githubDirty)
    return { destination, saved: sync.workspace?.base ? t.local : t.synced };
  if (sync.pushing) return { destination, saved: t.working, pushing: true };
  if (sync.error) return { destination, saved: t.paused, failed: true };
  return {
    destination,
    saved: sync.workspace?.interval ? t.scheduled : t.local,
  };
}
