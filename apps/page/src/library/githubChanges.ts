import { diffArrays, diffLines } from 'diff';
import type { Node } from 'prosemirror-model';
import { parseMarkdown } from '../editor/markdown.ts';
import { schema } from '../editor/schema.ts';
import { sourceText } from './documents.ts';
import type { PageDocument } from './storage.ts';

const limits = { maxEditLength: 512, timeout: 100 };

function contentEnd(text: string) {
  let end = text.length;
  while (end && /[\r\n]/.test(text[end - 1]!)) end--;
  return end;
}

function hasImage(node: Node): boolean {
  return node.type === schema.nodes.image || node.children.some(hasImage);
}

// Try a single text substitution before rewriting e.g. an entire list.
// Only keep the spelling if it parses back to precisely the edited block.
function editText(
  source: string,
  before: Node,
  after: Node,
  format: 'md' | 'mdx'
) {
  const pos = before.content.findDiffStart(after.content);
  if (pos === null || !before.sameMarkup(after)) return;
  const textAt = (block: Node) =>
    (block.nodeAt(pos) ?? block.resolve(pos).nodeBefore)?.text;
  const from = textAt(before);
  const to = textAt(after);
  if (
    !from ||
    !to ||
    from === to ||
    to.includes('\n') ||
    !source.includes(from)
  )
    return;
  const updated = source.replace(from, () => to);
  try {
    const parsed = parseMarkdown(updated, format);
    if (parsed?.childCount === 1 && parsed.firstChild?.eq(after))
      return updated;
  } catch {
    // The edit may need escaping to form valid MDX.
  }
}

export async function githubText(
  doc: PageDocument,
  filename: string,
  original?: string
): Promise<string> {
  const format = /\.mdx$/i.test(filename) ? 'mdx' : 'md';
  if (original === undefined) return sourceText(doc, format);

  // The parser normalizes newlines. Map its line numbers to the original
  // offsets so even a file with mixed line endings keeps untouched bytes.
  const bom = original.startsWith('\uFEFF') ? '\uFEFF' : '';
  const source = original.slice(bom.length);
  const newline = source.match(/\r\n?|\n/)?.[0] ?? '\n';
  const starts = [0];
  for (const match of source.matchAll(/\r\n?|\n/g))
    starts.push(match.index + match[0].length);
  const ranges: { from: number; to: number }[] = [];
  const before = parseMarkdown(source, format, ({ start, end }) => {
    ranges.push({
      from: starts[start.line - 1]!,
      to: starts[end.line - 1]! + end.column - 1,
    });
  })!;
  const after = schema.nodeFromJSON(doc.content);
  if (before.content.eq(after.content)) return original;

  const changes = diffArrays([...before.children], [...after.children], {
    ...limits,
    comparator: (a, b) => a.eq(b),
  });
  async function render(value: PageDocument) {
    const text = await sourceText(value, format);
    return text.slice(0, -1).replaceAll('\n', newline);
  }

  // Empty editor paragraphs at either edge aren't blocks in Markdown.
  // Reusing the file's edges avoids accumulating blank lines on each save.
  function withEdges(text: string) {
    const prefix = source.slice(0, ranges[0]?.from ?? 0);
    const suffix = source.slice(
      Math.min(ranges.at(-1)?.to ?? 0, contentEnd(source))
    );
    const body = text.slice(0, contentEnd(text)).replace(/^[\r\n]+/, '');
    return bom + prefix + body + suffix;
  }

  // Embedded images share numbered definitions across the whole export.
  if (!changes || !ranges.length || hasImage(after)) {
    return withEdges(await render(doc));
  }

  // Reuse the separator between adjacent blocks with the same types.
  // Newly adjacent paragraphs need a blank line to stay separate.
  let result = '';
  let previous: number | undefined;
  let index = 0;
  for (let i = 0; i < changes.length; i++) {
    const change = changes[i]!;
    const first = index;
    if (!change.added) index += change.count;
    if (change.removed && !changes[i + 1]?.added) continue;
    const blocks = change.removed ? changes[++i]!.value : change.value;

    if (previous !== undefined) {
      result +=
        previous === first &&
        !change.added &&
        before.child(first).type === blocks[0]!.type
          ? source.slice(ranges[first - 1]!.to, ranges[first]!.from)
          : newline.repeat(2);
    }
    previous =
      !change.added && before.child(index - 1).type === blocks.at(-1)!.type
        ? index
        : -1;

    if (change.removed && change.count === 1 && blocks.length === 1) {
      const raw = source.slice(ranges[first]!.from, ranges[first]!.to);
      const edited = editText(raw, before.child(first), blocks[0]!, format);
      if (edited !== undefined) {
        result += edited;
        continue;
      }
    }
    if (change.added || change.removed) {
      const content = schema.node('doc', null, blocks).toJSON();
      result += await render({ ...doc, content });
    } else {
      result += source.slice(ranges[first]!.from, ranges[index - 1]!.to);
    }
  }
  return withEdges(result);
}

type DiffLine = { kind: 'added' | 'removed' | 'same' | 'gap'; text: string };

export function githubDiff(before: string, after: string): DiffLine[] {
  if (before === after) return [];
  const normalize = (value: string) =>
    value.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  const showEndings = normalize(before) === normalize(after);
  const changes = diffLines(before, after, limits) ?? [
    { value: before, removed: true, added: false },
    { value: after, removed: false, added: true },
  ];
  const result: DiffLine[] = [];
  const gap: DiffLine = { kind: 'gap', text: '…' };
  for (const [index, change] of changes.entries()) {
    if (!change.value) continue;
    const kind = change.added ? 'added' : change.removed ? 'removed' : 'same';
    const value =
      showEndings && kind !== 'same'
        ? change.value.replaceAll('\r', '␍').replaceAll('\n', '␊\n')
        : change.value;
    const lines = value.replace(/\r?\n$/, '').split(/\r?\n/);
    const head = kind === 'same' ? (index ? 3 : 0) : 125;
    const tail = kind === 'same' ? (index + 1 < changes.length ? 3 : 0) : 125;
    const visible =
      lines.length > head + tail
        ? [...lines.slice(0, head), null, ...lines.slice(lines.length - tail)]
        : lines;
    for (const text of visible) {
      if (result.length >= 500) return [...result, gap];
      result.push(text === null ? gap : { kind, text });
    }
  }
  return result;
}
