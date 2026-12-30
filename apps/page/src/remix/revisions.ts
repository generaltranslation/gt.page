import { UserError } from '../editor/locale.ts';
import { revisionErrors } from './errors.ts';
import type { Sources } from './edits.ts';

export type Revision = {
  id: string;
  sources: Sources;
  js: string;
  css: string;
  documentVersion?: number;
};

const buildKey = 'gt-page-build';
const undoKey = 'gt-page-previous-build';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function parse(raw: string | null): Revision | undefined {
  if (!raw) return;
  let build;
  try {
    build = JSON.parse(raw);
  } catch {
    throw new UserError(revisionErrors.invalid);
  }
  if (!build) return;
  if (
    typeof build.id !== 'string' ||
    !build.id ||
    typeof build.js !== 'string' ||
    typeof build.css !== 'string' ||
    !build.sources ||
    typeof build.sources['Page.tsx'] !== 'string'
  )
    throw new UserError(revisionErrors.invalid);
  // Older builds routed package imports to an embedded source file. Keep
  // their executable and stored bytes intact. New previews use the public
  // packages, so exclude that obsolete dependency from editable sources.
  if (
    Object.hasOwn(build.sources, 'gt-grader.ts') &&
    build.js.includes("return load('gt-grader.ts')")
  )
    delete build.sources['gt-grader.ts'];
  return build;
}

export function readBuild(storage: Store) {
  return parse(storage.getItem(buildKey));
}

// The persisted build stays compatible with existing profiles. Keep one undo
// checkpoint in the current tab only, including across a page reload.
export function changeBuild(
  local: Store,
  session: Store,
  current: Revision | undefined,
  change: { save: Revision } | 'undo' | 'reset'
) {
  const raw = local.getItem(buildKey);
  if (parse(raw)?.id !== current?.id)
    throw new UserError(revisionErrors.changed);
  if (change === 'reset') {
    local.removeItem(buildKey);
    session.removeItem(undoKey);
    return;
  }
  const backup = session.getItem(undoKey);
  if (change === 'undo') {
    if (!current || !backup?.startsWith(current.id + '\n'))
      throw new UserError(revisionErrors.undo);
    const previous = backup.slice(current.id.length + 1);
    const build = parse(previous);
    if (build) local.setItem(buildKey, previous);
    else local.removeItem(buildKey);
    session.removeItem(undoKey);
    return build;
  }
  session.setItem(undoKey, change.save.id + '\n' + (raw ?? 'null'));
  try {
    local.setItem(buildKey, JSON.stringify(change.save));
  } catch (error) {
    if (backup) session.setItem(undoKey, backup);
    else session.removeItem(undoKey);
    throw error;
  }
  return change.save;
}

export function canUndo(storage: Store, current?: Revision) {
  return !!current && !!storage.getItem(undoKey)?.startsWith(current.id + '\n');
}
