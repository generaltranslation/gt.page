import type { Node } from 'prosemirror-model';
import { UserError } from '../editor/locale.ts';
import { safeUrl, schema, type DocumentContent } from '../editor/schema.ts';
import { textChanges } from '../editor/textChanges.ts';
import type { GoogleParagraph, GoogleTab } from './googleTypes.ts';
import { libraryErrors } from './errors.ts';

function unsupported(): never {
  throw new UserError(libraryErrors.googleUnsupportedEdit);
}

type Line = {
  node: Node;
  list: string;
  depth: number;
  order: number;
  source?: GoogleParagraph;
};

// Each cell, and the prose before and after each table, has its own address
// space. Never infer Google indices from the size of a ProseMirror table.
function layout(content: DocumentContent, sources?: GoogleParagraph[]) {
  const doc = schema.nodeFromJSON(content);
  doc.check();
  if (doc.type !== schema.nodes.doc) unsupported();
  const boundaries: string[] = [];
  const sections: Line[][] = [[]];
  let index = 0;
  function boundary(value: string) {
    boundaries.push(value);
    sections.push([]);
  }
  function visit(node: Node, list = '', depth = 0, order = 1) {
    const type = node.type.name;
    if (type === 'bullet_list' || type === 'ordered_list') {
      const ordinal = type === 'ordered_list' ? Number(node.attrs.order) : 1;
      node.forEach((item) => {
        item.forEach((child, _, i) => {
          // A continuation paragraph inside one list item has no Docs equivalent.
          if (
            i &&
            child.type !== schema.nodes.bullet_list &&
            child.type !== schema.nodes.ordered_list
          )
            unsupported();
          visit(child, type, depth + 1, ordinal);
        });
      });
    } else if (
      type === 'google_table' ||
      type === 'google_row' ||
      type === 'google_cell'
    ) {
      boundary(type + JSON.stringify(node.attrs));
      node.forEach((child) => visit(child));
      boundary('/');
    } else if (type === 'paragraph' || type === 'heading' || type === 'title') {
      sections
        .at(-1)!
        .push({ node, list, depth, order, source: sources?.[index++] });
    } else {
      unsupported();
    }
  }
  doc.forEach((child) => visit(child));
  if (sources && sources.length !== index) unsupported();
  return { doc, sections, boundaries };
}

function same(a: Line, b: Line) {
  return (
    a.list === b.list &&
    a.depth === b.depth &&
    a.order === b.order &&
    a.node.eq(b.node)
  );
}

function paragraphName({ node }: Line) {
  if (node.type === schema.nodes.heading) return 'HEADING_' + node.attrs.level;
  return node.type === schema.nodes.title ? 'TITLE' : 'NORMAL_TEXT';
}

const plain = {
  bold: false,
  italic: false,
  underline: false,
  strikethrough: false,
  link: '',
};
type Style = typeof plain & { fontSize: number | null };

function textStyle(run: Node) {
  const style: Style = { ...plain, fontSize: null };
  for (const mark of run.marks) {
    switch (mark.type.name) {
      case 'strong':
        style.bold = true;
        break;
      case 'em':
        style.italic = true;
        break;
      case 'underline':
        style.underline = true;
        break;
      case 'strike':
        style.strikethrough = true;
        break;
      case 'font_size':
        style.fontSize = mark.attrs.pt;
        break;
      case 'link': {
        const { href, title } = mark.attrs;
        if (typeof href !== 'string' || !safeUrl(href) || title) unsupported();
        style.link = href;
        break;
      }
      default:
        unsupported();
    }
  }
  return style;
}

const fields = [
  'bold',
  'italic',
  'underline',
  'strikethrough',
  'link',
] as const;

// Keep the last newline in place. Google owns that character even at the end
// of a table cell. Style offsets, like API ranges, count UTF-16 code units.
function richText(lines: Line[]) {
  let text = '';
  const styles: (Style | undefined)[] = [];
  for (const { node } of lines) {
    node.forEach((run) => {
      if (!run.isText || !run.text || /[\n\r\uD800-\uDFFF]/u.test(run.text))
        unsupported();
      const style = textStyle(run);
      text += run.text;
      for (let i = 0; i < run.text.length; i++) styles.push(style);
    });
    text += '\n';
    styles.push(undefined);
  }
  return { text: text.slice(0, -1), styles };
}

function formatChange(previous: Partial<Style> | undefined, current: Style) {
  // Removing a link can also reset the run's other styles. Provide them
  // together in that case. A masked link with no value clears its URL.
  const linkChanged = previous?.link !== current.link;
  const changed: (keyof Style)[] = fields.filter(
    (key) => linkChanged || previous[key] !== current[key]
  );
  const patch: Record<string, unknown> = {};
  for (const key of changed) {
    if (key === 'link') {
      if (current.link) patch.link = { url: current.link };
    } else {
      patch[key] = current[key];
    }
  }
  // A masked but unset fontSize restores the paragraph's inherited size.
  if (
    previous?.fontSize !== current.fontSize ||
    (linkChanged && current.fontSize)
  ) {
    changed.push('fontSize');
    if (current.fontSize)
      patch.fontSize = { magnitude: current.fontSize, unit: 'PT' };
  }
  if (!changed.length) return;
  return { textStyle: patch, fields: changed.join(',') };
}

export function googleRequests(base: GoogleTab, next: DocumentContent) {
  return googleBatch(base, next).requests;
}

// Google can transform ordinary inline edits against concurrent writes.
// Keep a strict revision for changes to paragraph boundaries or structure.
export function googleBatch(base: GoogleTab, next: DocumentContent) {
  let inline = true;
  const before = layout(base.content, base.paragraphs);
  const after = layout(next);
  if (JSON.stringify(before.boundaries) !== JSON.stringify(after.boundaries))
    unsupported();
  let lastEnd = 0;
  for (const paragraph of base.paragraphs) {
    if (paragraph.protected && (!paragraph.start || !paragraph.end)) continue;
    if (paragraph.start < lastEnd || paragraph.end <= paragraph.start)
      unsupported();
    lastEnd = paragraph.end;
  }
  const requests: object[] = [];
  const tab = base.id ? { tabId: base.id } : {};
  const range = (startIndex: number, endIndex: number) => ({
    ...tab,
    startIndex,
    endIndex,
  });

  function patch(old: Line[], updated: Line[]) {
    const start = old[0]?.source?.start;
    if (!start || start < 1 || !updated.length) unsupported();
    if (
      old.length !== updated.length ||
      old.some((line, i) => {
        const next = updated[i]!;
        return (
          !line.node.sameMarkup(next.node) ||
          line.list !== next.list ||
          line.depth !== next.depth ||
          line.order !== next.order
        );
      })
    )
      inline = false;
    let pos = start;
    for (const { node, source } of old) {
      if (
        !source ||
        source.protected ||
        source.start !== pos ||
        !Number.isSafeInteger(pos) ||
        source.end !== pos + node.textContent.length + 1
      )
        unsupported();
      pos = source.end;
    }
    const current = richText(old);
    const desired = richText(updated);
    const edits = textChanges(current.text, desired.text);
    for (const { from, to, at, end } of edits.toReversed()) {
      if (from < to)
        requests.push({
          deleteContentRange: { range: range(start + from, start + to) },
        });
      if (at < end) {
        const text = desired.text.slice(at, end);
        // Docs silently strips these characters. That would invalidate every
        // following style range and lose text without producing an API error.
        if (
          Array.from(text).some((ch) => {
            const code = ch.charCodeAt(0);
            return (
              (code < 32 && code !== 9 && code !== 10) ||
              (code >= 0xe000 && code <= 0xf8ff)
            );
          })
        )
          unsupported();
        requests.push({
          insertText: { location: { ...tab, index: start + from }, text },
        });
      }
    }

    let offset = start;
    const first = old[0]!;
    const mixedStyles = old.some(
      (p) => paragraphName(p) !== paragraphName(first)
    );
    const mixedLists = old.some(
      (p) =>
        p.list !== first.list ||
        p.depth !== first.depth ||
        p.order !== first.order
    );
    for (const line of updated) {
      const length = line.node.textContent.length;
      const span = range(offset, offset + Math.max(1, length));
      const namedStyleType = paragraphName(line);
      const bullets =
        mixedLists ||
        first.list !== line.list ||
        first.depth !== line.depth ||
        first.order !== line.order;
      if (
        bullets &&
        (line.depth > 1 ||
          (line.list && line.order !== first.order) ||
          line.node.textContent.startsWith('\t'))
      )
        unsupported();
      if (bullets && !line.list)
        requests.push({ deleteParagraphBullets: { range: span } });
      if (
        mixedStyles ||
        namedStyleType !== paragraphName(first) ||
        (bullets && !line.list)
      ) {
        requests.push({
          updateParagraphStyle: {
            range: span,
            paragraphStyle: { namedStyleType },
            fields:
              bullets && !line.list
                ? 'namedStyleType,indentStart,indentFirstLine'
                : 'namedStyleType',
          },
        });
      }
      if (bullets && line.list)
        requests.push({
          createParagraphBullets: {
            range: span,
            bulletPreset:
              line.list === 'ordered_list'
                ? 'NUMBERED_DECIMAL_ALPHA_ROMAN'
                : 'BULLET_DISC_CIRCLE_SQUARE',
          },
        });
      offset += length + 1;
    }

    // Compare only the fields that changed on surviving runs. Inserted text
    // otherwise inherits its neighbour's formatting, including hyperlinks.
    const inherited = edits.map(({ from, to }) => {
      const left = current.styles[from - 1],
        right = current.styles[to];
      // Only reset the size if an inserted run might inherit an explicit size.
      const styled = fields.some((key) => left?.[key] || right?.[key]);
      return {
        ...(styled ? {} : plain),
        fontSize: left?.fontSize || right?.fontSize ? undefined : null,
      };
    });
    let shift = 0,
      editIndex = 0;
    function previous(index: number) {
      while (editIndex < edits.length) {
        const edit = edits[editIndex]!;
        if (index < edit.at) break;
        if (index < edit.end) return inherited[editIndex];
        shift = edit.to - edit.end;
        editIndex++;
      }
      return current.styles[index + shift];
    }
    for (let i = 0; i < desired.text.length;) {
      const style = desired.styles[i];
      if (!style) {
        i++;
        continue;
      }
      const prior = previous(i);
      let end = i + 1;
      while (
        end < desired.text.length &&
        desired.styles[end] === style &&
        previous(end) === prior
      )
        end++;
      const change = formatChange(prior, style);
      if (change)
        requests.push({
          updateTextStyle: { range: range(start + i, start + end), ...change },
        });
      i = end;
    }
  }

  // Work backwards so changes to earlier paragraphs cannot shift a later
  // range. Trim common lines on both ends of paragraph splits and joins.
  function section(old: Line[], updated: Line[]) {
    if (old.length === updated.length) {
      for (let i = old.length - 1; i >= 0; i--) {
        if (same(old[i]!, updated[i]!)) continue;
        const end = i + 1;
        // Convert consecutive paragraphs together, in reading order, so an
        // ordered list shares one counter instead of starting over on every line.
        while (
          i > 0 &&
          updated[i]!.list &&
          !old[i]!.list &&
          updated[i - 1]!.list === updated[i]!.list &&
          !old[i - 1]!.list &&
          old[i - 1]!.source?.end === old[i]!.source?.start
        )
          i--;
        patch(old.slice(i, end), updated.slice(i, end));
      }
      return;
    }
    let a = old.length,
      b = updated.length,
      i = 0;
    while (i < a && i < b && same(old[i]!, updated[i]!)) i++;
    while (a > i && b > i && same(old[a - 1]!, updated[b - 1]!)) {
      a--;
      b--;
    }
    // A pure insertion or deletion needs a neighbouring paragraph to own
    // the newline, and must never pull a protected paragraph into the patch.
    if (a === i || b === i) {
      if (i && !old[i - 1]?.source?.protected) i--;
      else {
        a++;
        b++;
      }
    }
    patch(old.slice(i, a), updated.slice(i, b));
  }
  for (let s = before.sections.length - 1; s >= 0; s--) {
    const old = before.sections[s]!;
    const updated = after.sections[s]!;
    // Keep suggestions, comments and embedded objects as immutable anchors,
    // even if the user inserted paragraphs elsewhere in this section.
    let a = old.length,
      b = updated.length;
    for (let i = a - 1; i >= 0; i--) {
      if (!old[i]!.source?.protected) continue;
      let j = b - 1;
      while (j >= 0 && !same(old[i]!, updated[j]!)) j--;
      if (j < 0) unsupported();
      section(old.slice(i + 1, a), updated.slice(j + 1, b));
      a = i;
      b = j;
    }
    section(old.slice(0, a), updated.slice(0, b));
  }
  if (!requests.length && !before.doc.eq(after.doc)) unsupported();
  return { requests, inline };
}
