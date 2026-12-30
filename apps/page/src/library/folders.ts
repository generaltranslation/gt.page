export type Folder = { path: string; files: string[] };

export function parentFolder(path: string) {
  return path.substring(0, path.lastIndexOf('/'));
}

export function folderName(path: string) {
  return path.slice(path.lastIndexOf('/') + 1);
}

export function folderNameIssue(name: string) {
  if (!name.trim()) return 'empty';
  if (name === '.' || name === '..') return 'reserved';
  if (name.includes('/')) return 'slash';
  if (name !== name.trim() || /\p{Cc}/u.test(name)) return 'invalid';
}

export function validFolderName(name: string) {
  return folderNameIssue(name) === undefined;
}

// The root is implicit. Any document without a valid folder stays visible there.
export function readFolders(
  value: unknown,
  docs: readonly { id: string }[]
): Folder[] {
  if (!Array.isArray(value)) return [];
  const paths = new Map<string, unknown[]>();
  for (const item of value) {
    if (
      typeof item?.path === 'string' &&
      item.path.split('/').every(validFolderName) &&
      Array.isArray(item.files) &&
      !paths.has(item.path)
    )
      paths.set(item.path, item.files);
  }

  // Children can precede their parents after moving a subtree.
  const remaining = new Set(docs.map((doc) => doc.id));
  const folders: Folder[] = [];
  for (const [path, ids] of paths) {
    let parent = parentFolder(path);
    while (parent && paths.has(parent)) parent = parentFolder(parent);
    if (parent) continue;
    const files = ids.filter(
      (id): id is string => typeof id === 'string' && remaining.delete(id)
    );
    folders.push({ path, files });
  }
  return folders;
}

export function moveToFolder(
  folders: readonly Folder[],
  id: string,
  path: string
): Folder[] {
  if (!id || (path && !folders.some((folder) => folder.path === path)))
    return folders.slice();
  return folders.map((folder) => {
    const { files } = folder;
    const target = folder.path === path;
    if (files.includes(id) === target) return folder;
    return {
      path: folder.path,
      files: target ? [...files, id] : files.filter((file) => file !== id),
    };
  });
}

export function renameFolder(
  folders: readonly Folder[],
  path: string,
  next: string
): Folder[] {
  const paths = new Set(folders.map((folder) => folder.path));
  const parent = parentFolder(next);
  if (
    !paths.has(path) ||
    !next.split('/').every(validFolderName) ||
    paths.has(next) ||
    next.startsWith(path + '/') ||
    (parent && !paths.has(parent))
  )
    return folders.slice();
  return folders.map((folder) =>
    folder.path === path || folder.path.startsWith(path + '/')
      ? { ...folder, path: next + folder.path.slice(path.length) }
      : folder
  );
}
