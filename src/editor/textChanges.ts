// For a long, lightly edited paragraph use Myers' shortest edit path. Each
// diagonal k = x - y keeps the furthest old-text position reached so far.
// Each step costs one insertion or deletion, skipping equal characters free.
function sparsePath(
  a: string[],
  b: string[],
  start: number,
  m: number,
  n: number
) {
  const limit = 192;
  if (Math.abs(m - n) > limit || start === m || start === n) return;

  // Bound both the trace (under 75 KiB) and repeated scans of similar text.
  // If either budget runs out, replace the trimmed span in one operation.
  let budget = 100_000 + 2 * (m + n - 2 * start);
  const center = limit + 1;
  const width = 2 * center + 1;
  const reach = new Int32Array(width);
  const trace = new Uint8Array((limit + 1) * width);
  reach[center + 1] = start;
  for (let d = 0; d <= limit; d++) {
    for (let k = -d; k <= d; k += 2) {
      const index = center + k;
      const remove =
        k !== -d && (k === d || reach[index - 1]! >= reach[index + 1]!);
      trace[d * width + index] = Number(remove);
      let x = remove ? reach[index - 1]! + 1 : reach[index + 1]!;
      let y = x - k;
      while (x < m && y < n && a[x] === b[y]) {
        if (--budget < 0) return;
        x++;
        y++;
      }
      reach[index] = x;
      if (x === m && y === n) {
        // Replay from the end of this stack. The forward pass below can
        // recover each run of equal characters without storing its length.
        const steps: boolean[] = [];
        let diagonal = index;
        for (let row = d; row > 0; row--) {
          const deletion = !!trace[row * width + diagonal];
          steps.push(deletion);
          diagonal += deletion ? -1 : 1;
        }
        return steps;
      }
    }
  }
}

// Locate disjoint changes in a paragraph without rewriting the words in
// between (which can have styles that aren't exposed by the editor). Align
// code points to keep pairs intact and return offsets in UTF-16 units.
export function textChanges(before: string, after: string) {
  const a = Array.from(before);
  const b = Array.from(after);
  let i = 0,
    start = 0;
  while (i < a.length && a[i] === b[i]) start += a[i++]!.length;
  let m = a.length,
    n = b.length;
  while (m > i && n > i && a[m - 1] === b[n - 1]) {
    m--;
    n--;
  }
  const edits: { from: number; to: number; at: number; end: number }[] = [];
  const width = n - i + 1;
  const size = width * (m - i + 1);
  const grid = new Uint16Array(size <= 100_000 ? size : 0);
  const steps = grid.length ? undefined : sparsePath(a, b, i, m, n);
  const origin = i;
  const score = (x: number, y: number) => (x - origin) * width + y - origin;
  if (grid.length) {
    for (let x = m - 1; x >= i; x--) {
      for (let y = n - 1; y >= i; y--) {
        grid[score(x, y)] =
          a[x] === b[y]
            ? 1 + grid[score(x + 1, y + 1)]!
            : Math.max(grid[score(x + 1, y)]!, grid[score(x, y + 1)]!);
      }
    }
  }
  let j = i,
    from = start,
    to = start,
    at = start,
    end = start;
  function flush() {
    if (from !== to || at !== end) edits.push({ from, to, at, end });
  }
  while (i < m || j < n) {
    if (i < m && j < n && (grid.length || steps) && a[i] === b[j]) {
      flush();
      from = to += a[i++]!.length;
      at = end += b[j++]!.length;
    } else if (
      steps
        ? steps.pop()
        : j === n ||
          (i < m &&
            (!grid.length || grid[score(i + 1, j)]! >= grid[score(i, j + 1)]!))
    ) {
      to += a[i++]!.length;
    } else {
      end += b[j++]!.length;
    }
  }
  flush();
  return edits;
}
