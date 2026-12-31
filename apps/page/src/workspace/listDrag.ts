// Equal-height lists have N row positions for sorting, but N + 1 gaps
// when inserting an item from another list.
export function listPosition(
  offset: number,
  height: number,
  count: number,
  grab?: number
) {
  if (!count || height <= 0) return { top: 0, index: 0 };
  const row = height / count;
  const end = grab === undefined ? height : height - row;
  const top = Math.max(0, Math.min(end, offset - (grab ?? 0)));
  return { top, index: Math.round(top / row) };
}
