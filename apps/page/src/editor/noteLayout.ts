type Range = { from: number; to: number };
export type NoteItem = { issue: number } | { passage?: Range };

// Put progress beside each passage flagged last time. A first check has no
// passages to go by, so it gets one note above the rest.
export function noteItems(
  issues: readonly Range[],
  checking: boolean,
  passages: readonly Range[] = []
): NoteItem[] {
  const items: NoteItem[] = [];
  let next = 0;
  if (checking && !passages.length) items.push({});
  issues.forEach(({ from }, issue) => {
    while (checking && passages[next] && passages[next]!.from <= from)
      items.push({ passage: passages[next++] });
    items.push({ issue });
  });
  if (checking)
    for (const passage of passages.slice(next)) items.push({ passage });
  return items;
}

// Keep every note in document order. When a highlight is selected, use any
// space above it before pushing the selected note below its line.
export function noteSpacing(
  anchors: number[],
  heights: number[],
  gap: number,
  selected?: number
) {
  const tops = anchors.slice();
  if (selected !== undefined && selected < tops.length) {
    for (let i = selected - 1; i >= 0; i--) {
      tops[i] = Math.min(tops[i]!, tops[i + 1]! - gap - heights[i]!);
    }
  }
  let next = 0;
  return tops.map((top, i) => {
    const space = Math.max(0, top - next);
    next += space + heights[i]! + gap;
    return space;
  });
}
