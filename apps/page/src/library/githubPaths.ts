import { locale } from '../editor/locale.ts';
import { parentFolder } from './folders.ts';

export type GitHubRow = {
  path: string;
  folder: boolean;
  level: number;
  position: number;
  size: number;
};

const collator = new Intl.Collator(locale, { numeric: true });

export function ancestors(paths: Iterable<string>) {
  const folders = new Set<string>();
  for (const path of paths) {
    let parent = parentFolder(path);
    while (parent && !folders.has(parent)) {
      folders.add(parent);
      parent = parentFolder(parent);
    }
  }
  return folders;
}

// Build once per repository listing. Only walk open directories as folders
// expand and keep path search independent of the current expansion state.
export function indexGitHubPaths(paths: readonly string[]) {
  const files = [...new Set(paths)];
  const folders = ancestors(files);
  const children = new Map<string, string[]>();
  function add(path: string) {
    const parent = parentFolder(path);
    const siblings = children.get(parent);
    if (siblings) siblings.push(path);
    else children.set(parent, [path]);
  }
  folders.forEach(add);
  files.forEach(add);
  for (const siblings of children.values())
    siblings.sort(
      (a, b) =>
        Number(folders.has(b)) - Number(folders.has(a)) ||
        collator.compare(a, b)
    );
  const search = files.map((path) => ({ path, key: path.toLowerCase() }));

  return (expanded: ReadonlySet<string>, query: string): GitHubRow[] => {
    if (query.trim()) {
      const terms = query.trim().toLowerCase().split(/\s+/);
      return search
        .filter(({ key }) => terms.every((term) => key.includes(term)))
        .map(({ path }, i, matches) => ({
          path,
          folder: false,
          level: 1,
          position: i + 1,
          size: matches.length,
        }));
    }
    const rows: GitHubRow[] = [];
    function visit(parent: string, level: number) {
      const group = children.get(parent);
      if (!group) return;
      for (const [i, path] of group.entries()) {
        const folder = folders.has(path);
        rows.push({ path, folder, level, position: i + 1, size: group.length });
        if (folder && expanded.has(path)) visit(path, level + 1);
      }
    }
    visit('', 1);
    return rows;
  };
}

// Keep the current keyboard target mounted even when scrolled offscreen.
export function treeWindow(
  count: number,
  height: number,
  top: number,
  rowHeight: number,
  focus: number
) {
  const start = Math.max(0, Math.floor(top / rowHeight) - 6);
  const end = Math.min(count, Math.ceil((top + height) / rowHeight) + 6);
  const indices: number[] = [];
  if (focus >= 0 && focus < start && focus < count) indices.push(focus);
  for (let i = start; i < end; i++) indices.push(i);
  if (focus >= end && focus < count) indices.push(focus);
  return indices;
}
