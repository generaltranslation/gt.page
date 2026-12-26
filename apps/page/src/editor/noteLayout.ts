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
