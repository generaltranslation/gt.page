// Folder membership filters one shared order. Locate the gap between
// destination siblings in that order after removing the source.
export function insertionIndex(
  docs: readonly { id: string }[],
  id: string,
  siblings: readonly { id: string }[],
  gap = siblings.length
) {
  const from = docs.findIndex((doc) => doc.id === id);
  if (from < 0 || !Number.isInteger(gap) || gap < 0 || gap > siblings.length)
    return;
  const before = siblings[gap];
  const anchor = before ?? siblings.at(-1);
  if (!anchor) return from;
  const index = docs.findIndex((doc) => doc.id === anchor.id);
  if (index < 0 || index === from) return;
  const position = before ? index : index + 1;
  return from < position ? position - 1 : position;
}

export function moveDocument<T extends { id: string }>(
  docs: T[],
  id: string,
  to: number
): T[] {
  if (!Number.isInteger(to) || to < 0 || to >= docs.length) return docs;
  const from = docs.findIndex((doc) => doc.id === id);
  if (from < 0 || from === to) return docs;
  const next = docs.slice();
  next.splice(from, 1);
  next.splice(to, 0, docs[from]!);
  return next;
}

export function restoreOrder<T extends { id: string }>(
  docs: T[],
  order: unknown
): T[] {
  if (!Array.isArray(order) || !order.length) return docs;
  const rank = new Map<string, number>();
  for (const id of order) {
    if (typeof id === 'string' && !rank.has(id)) rank.set(id, rank.size);
  }
  // Stable sorting keeps new documents in their original order at the top.
  return docs
    .slice()
    .sort((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1));
}
