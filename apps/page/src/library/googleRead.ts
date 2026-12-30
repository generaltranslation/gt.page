import {
  isFontSize,
  safeGoogleImage,
  safeUrl,
  schema,
  type DocumentContent,
} from '../editor/schema.ts';
import { editor } from '../editor/messages.en-US.ts';
import { formatMessage } from '../editor/locale.ts';
import type {
  GoogleDocument,
  GoogleParagraph,
  GoogleTab,
} from './googleTypes.ts';
import { GoogleError } from './googleClient.ts';
import { google } from './messages.en-US.ts';

type Fields = Record<string, unknown>;
type Marks = NonNullable<DocumentContent['marks']>;

function invalid(): never {
  throw new GoogleError('invalidDocument');
}

function fields(value: unknown = {}): Fields {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Fields;
}

function records(value: unknown = []): Fields[] {
  if (!Array.isArray(value)) invalid();
  return value.map(fields);
}

function text(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function ids(value: unknown) {
  return new Set(Array.isArray(value) ? value.map(text).filter(Boolean) : []);
}

function index(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : 0;
}

function lookup(map: unknown, id: string) {
  const entries = fields(map);
  return Object.hasOwn(entries, id) ? fields(entries[id]) : {};
}

function suggested(data: Fields) {
  return Object.entries(data).some(
    ([key, value]) =>
      key.startsWith('suggested') && value && Object.keys(value).length
  );
}

type Anchor = { start: number; end: number; ids: string[] };

// Anchors belong to a tab, while several document-level threads may share one.
// Advance through their ranges in parallel with the body, including table cells.
function commentRanges(
  tab: Fields,
  tabId: string,
  threads: Map<string, string[]>
) {
  const ranges: Anchor[] = [];
  for (const [key, value] of Object.entries(fields(tab.commentAnchors))) {
    const anchor = fields(value);
    const id = text(anchor.anchorId) || key;
    for (const range of records(anchor.ranges)) {
      if (range.segmentId || (range.tabId && range.tabId !== tabId)) continue;
      const start = index(range.startIndex);
      const end = index(range.endIndex);
      if (end >= start)
        ranges.push({ start, end, ids: threads.get(id) ?? [id] });
    }
  }
  ranges.sort((a, b) => a.start - b.start);
  let next = 0;
  let active: Anchor[] = [];
  return (start: number, end: number) => {
    while (next < ranges.length && ranges[next]!.start < end)
      active.push(ranges[next++]!);
    active = active.filter(
      (range) => range.end > start || range.start === start
    );
    return active;
  };
}

function marksFor(run: Fields): Marks {
  const style = fields(run.textStyle);
  const marks: Marks = [];
  if (style.bold === true) marks.push({ type: 'strong' });
  if (style.italic === true) marks.push({ type: 'em' });
  if (style.underline === true) marks.push({ type: 'underline' });
  if (style.strikethrough === true) marks.push({ type: 'strike' });
  const { magnitude, unit } = fields(style.fontSize);
  if (unit === 'PT' && isFontSize(magnitude))
    marks.push({ type: 'font_size', attrs: { pt: magnitude } });
  const href = text(fields(style.link).url);
  if (safeUrl(href)) marks.push({ type: 'link', attrs: { href } });
  for (const id of ids(run.suggestedInsertionIds))
    marks.push({ type: 'google_insert', attrs: { id } });
  for (const id of ids(run.suggestedDeletionIds))
    marks.push({ type: 'google_delete', attrs: { id } });
  return marks;
}

function withComments(
  marks: Marks,
  anchors: Anchor[],
  start: number,
  end: number
): Marks {
  if (!anchors.length) return marks;
  const found = new Set<string>();
  for (const anchor of anchors)
    if (anchor.start < end && anchor.end > start)
      for (const id of anchor.ids) found.add(id);
  return [
    ...marks,
    ...Array.from(found, (id) => ({ type: 'google_comment', attrs: { id } })),
  ];
}

function pushText(
  content: DocumentContent[],
  value: string,
  start: number,
  marks: Marks,
  anchors: Anchor[]
) {
  // Offsets in both formats count UTF-16 units. A range can cross several
  // formatted runs, or start and finish in the middle of one.
  if (!value) return;
  if (!anchors.length && !/[\n\v\uE907]/.test(value)) {
    content.push({ type: 'text', text: value, marks });
    return;
  }
  const end = start + value.length;
  const cuts = new Set([start, end]);
  for (const anchor of anchors) {
    if (anchor.start > start && anchor.start < end) cuts.add(anchor.start);
    if (anchor.end > start && anchor.end < end) cuts.add(anchor.end);
  }
  let from = start;
  for (const to of [...cuts].sort((a, b) => a - b)) {
    if (to === from) continue;
    const slice = value.slice(from - start, to - start);
    const styles = withComments(marks, anchors, from, to);
    for (const part of slice.split(/([\n\v\uE907])/)) {
      if (!part) continue;
      if (part === '\n' || part === '\v')
        content.push({ type: 'hard_break', marks: styles });
      else if (part === '\uE907')
        content.push({ ...object(google.object), marks: styles });
      else content.push({ type: 'text', text: part, marks: styles });
    }
    from = to;
  }
}

function object(label: string, id = ''): DocumentContent {
  return {
    type: 'google_object',
    attrs: { label: label || google.object, id },
  };
}

function pixels(dimension: unknown) {
  const { magnitude, unit } = fields(dimension);
  if (
    typeof magnitude !== 'number' ||
    !(magnitude > 0) ||
    !Number.isFinite(magnitude)
  )
    return null;
  return Math.min(
    4096,
    Math.max(1, Math.round(magnitude * (unit === 'PT' ? 4 / 3 : 1)))
  );
}

function embedded(properties: unknown, id: string): DocumentContent {
  const data = fields(fields(properties).embeddedObject);
  const src = text(fields(data.imageProperties).contentUri);
  const alt = text(data.description) || text(data.title);
  if (!safeGoogleImage(src))
    return object(
      alt || (data.imageProperties ? google.image : google.object),
      id
    );
  const size = fields(data.size);
  return {
    type: 'google_image',
    attrs: {
      id,
      src,
      alt: alt || google.image,
      width: pixels(size.width),
      height: pixels(size.height),
    },
  };
}

function atom(tab: Fields, type: string, data: Fields): DocumentContent {
  switch (type) {
    case 'inlineObjectElement': {
      const id = text(data.inlineObjectId);
      return embedded(lookup(tab.inlineObjects, id).inlineObjectProperties, id);
    }
    case 'person': {
      const person = fields(data.personProperties);
      return object(
        text(person.name) || text(person.email),
        text(data.personId)
      );
    }
    case 'richLink':
      return object(
        text(fields(data.richLinkProperties).title),
        text(data.richLinkId)
      );
    case 'dateElement':
      return object(
        text(fields(data.dateElementProperties).displayText) || google.date,
        text(data.dateId)
      );
    case 'dropdown':
      return object(
        text(fields(data.dropdownProperties).displayValue),
        text(data.dropdownId)
      );
    case 'footnoteReference':
      return object(
        text(data.footnoteNumber) || google.footnote,
        text(data.footnoteId)
      );
    case 'pageBreak':
      return object(google.pageBreak);
    case 'columnBreak':
      return object(google.columnBreak);
    case 'equation':
      return object(google.equation);
    case 'horizontalRule':
      return object('———');
    default:
      return object(google.object);
  }
}

type Context = {
  tab: Fields;
  notes: Map<string, string>;
  paragraphs: GoogleParagraph[];
  comments: ReturnType<typeof commentRanges>;
  counts: Map<string, number[]>;
};

function invalidOffsets(range: GoogleParagraph) {
  range.protected = true;
  range.invalidOffsets = true;
}

function paragraph(
  ctx: Context,
  data: Fields,
  range: GoogleParagraph
): DocumentContent {
  const { start, end } = range;
  const content: DocumentContent[] = [];
  const anchors = ctx.comments(start, end);
  const elements = records(data.elements);
  let cursor = start;
  let terminated = false;
  if (!start || anchors.length || suggested(data)) range.protected = true;
  for (const element of elements) {
    const kind =
      Object.keys(element).find(
        (key) => key !== 'startIndex' && key !== 'endIndex'
      ) ?? '';
    const run = fields(element[kind]);
    const marks = marksFor(run);
    const from = index(element.startIndex) || cursor;
    if (element.startIndex !== undefined && element.startIndex !== cursor)
      invalidOffsets(range);
    if (suggested(run)) range.protected = true;
    if (kind === 'textRun') {
      const raw = text(run.content);
      terminated = element === elements.at(-1) && raw.endsWith('\n');
      const value = terminated ? raw.slice(0, -1) : raw;
      if (/[\n\v\uE907]/.test(value)) range.protected = true;
      pushText(content, value, from, marks, anchors);
      cursor = from + raw.length;
    } else {
      range.protected = true;
      cursor = index(element.endIndex) || from + 1;
      if (kind === 'footnoteReference')
        ctx.notes.set(text(run.footnoteId), text(run.footnoteNumber));
      content.push({
        ...atom(ctx.tab, kind, run),
        marks: withComments(marks, anchors, from, cursor),
      });
    }
    if (element.endIndex !== undefined && element.endIndex !== cursor)
      invalidOffsets(range);
  }
  for (const id of ids(data.positionedObjectIds)) {
    range.protected = true;
    content.push(
      embedded(
        lookup(ctx.tab.positionedObjects, id).positionedObjectProperties,
        id
      )
    );
  }
  if (!terminated || end !== cursor) invalidOffsets(range);
  const name = text(fields(data.paragraphStyle).namedStyleType);
  if (!range.listId) {
    if (name === 'TITLE') return { type: 'title', content };
    if (/^HEADING_[1-6]$/.test(name))
      return {
        type: 'heading',
        attrs: { level: Number(name.at(-1)) },
        content,
      };
  }
  return { type: 'paragraph', content };
}

type ListLevel = { id: string; depth: number; items: DocumentContent[] };

// Nest under the previous item without manufacturing missing paragraphs.
function appendItem(
  ctx: Context,
  blocks: DocumentContent[],
  stack: ListLevel[],
  id: string,
  depth: number,
  node: DocumentContent
) {
  if (depth > 32) invalid();
  // A list ID can resume after intervening prose. Starting another item
  // resets only the counts for deeper levels.
  const counts = ctx.counts.get(id) ?? [];
  counts.length = depth + 1;
  const previous = counts[depth] ?? 0;
  counts[depth] = previous + 1;
  ctx.counts.set(id, counts);
  while (
    stack.length &&
    (stack.at(-1)!.depth > depth || stack.at(-1)!.id !== id)
  )
    stack.pop();
  let level = stack.at(-1);
  if (!level || level.depth !== depth) {
    const properties = fields(lookup(ctx.tab.lists, id).listProperties);
    const style = records(properties.nestingLevels)[depth];
    const glyph = text(style?.glyphType);
    const ordered =
      /^(?:DECIMAL|ZERO_DECIMAL|UPPER_ALPHA|ALPHA|UPPER_ROMAN|ROMAN)$/.test(
        glyph
      );
    const order =
      style?.startNumber === 0 && glyph.endsWith('DECIMAL')
        ? 0
        : index(style?.startNumber) || 1;
    const parent = level?.items.at(-1)?.content ?? blocks;
    level = { id, depth, items: [] };
    stack.push(level);
    parent.push({
      type: ordered ? 'ordered_list' : 'bullet_list',
      attrs: ordered ? { order: order + previous } : undefined,
      content: level.items,
    });
  }
  level.items.push({ type: 'list_item', content: [node] });
}

function blocks(
  ctx: Context,
  value: unknown,
  inTable = false,
  locked = false,
  depth = 0
): DocumentContent[] {
  if (depth > 32) invalid();
  const result: DocumentContent[] = [];
  const stack: ListLevel[] = [];
  for (const element of records(value)) {
    if (element.paragraph) {
      const data = fields(element.paragraph);
      const bullet = fields(data.bullet);
      const range: GoogleParagraph = {
        start: index(element.startIndex),
        end: index(element.endIndex),
        inTable,
      };
      if (locked) range.protected = true;
      const id = text(bullet.listId);
      if (id) {
        range.listId = id;
        range.nestingLevel = index(bullet.nestingLevel);
      }
      ctx.paragraphs.push(range);
      const node = paragraph(ctx, data, range);
      if (id) {
        appendItem(ctx, result, stack, id, range.nestingLevel!, node);
        continue;
      }
      result.push(node);
    } else if (element.table) {
      const table = fields(element.table);
      const rows = records(table.tableRows).map((row) => {
        const cells = records(row.tableCells).map((cell) => {
          const style = fields(cell.tableCellStyle);
          const readOnly =
            locked || suggested(table) || suggested(row) || suggested(cell);
          return {
            type: 'google_cell',
            attrs: {
              colspan: index(style.columnSpan) || 1,
              rowspan: index(style.rowSpan) || 1,
            },
            content: blocks(ctx, cell.content, true, readOnly, depth + 1),
          };
        });
        // Spans originating in earlier rows can cover every cell in a row.
        return { type: 'google_row', content: cells };
      });
      if (!rows.length) invalid();
      result.push({ type: 'google_table', content: rows });
    } else if (element.tableOfContents) {
      result.push(
        ...blocks(
          ctx,
          fields(element.tableOfContents).content,
          inTable,
          true,
          depth + 1
        )
      );
    } else if (!element.sectionBreak) invalid();
    stack.length = 0;
  }
  if (!result.length) {
    result.push({ type: 'paragraph' });
    ctx.paragraphs.push({ start: 0, end: 0, inTable, protected: true });
  }
  return result;
}

// Headers, footers and footnotes have independent Google index spaces. Show
// their text outside the editable body so their offsets never enter a save.
function pageDetails(tab: Fields, notes: Map<string, string>) {
  const details: NonNullable<GoogleTab['details']> = [];
  for (const kind of ['headers', 'footnotes', 'footers'] as const) {
    const sections = fields(tab[kind]);
    const ids =
      kind === 'footnotes'
        ? new Set([...notes.keys(), ...Object.keys(sections)])
        : Object.keys(sections);
    for (const id of ids) {
      const content = lookup(sections, id).content;
      if (!Array.isArray(content)) continue;
      const extra: Context = {
        tab,
        paragraphs: [],
        counts: new Map(),
        notes: new Map(),
        comments: () => [],
      };
      const doc = schema.nodeFromJSON({
        type: 'doc',
        content: blocks(extra, content),
      });
      doc.check();
      const value = doc
        .textBetween(
          0,
          doc.content.size,
          '\n',
          (node) => node.attrs.alt || node.attrs.label || '\n'
        )
        .trim();
      if (!value) continue;
      const number = notes.get(id);
      const label =
        kind === 'headers'
          ? google.header
          : kind === 'footers'
            ? google.footer
            : number
              ? formatMessage(google.noteNumber, { number })
              : google.footnote;
      details.push({ label, text: value, header: kind === 'headers' });
    }
  }
  return details;
}

export function readGoogleDocument(input: unknown): GoogleDocument {
  const document = fields(input);
  const id = text(document.documentId);
  if (!id) invalid();
  const threads = new Map<string, string[]>();
  for (const thread of records(document.comments)) {
    const anchor = text(thread.anchorId);
    const comment = text(thread.commentId);
    if (!anchor || !comment) continue;
    // Keep the anchor protected even after resolution. Only open threads
    // should have a visible highlight, including when they share a range.
    const active = threads.get(anchor) ?? [];
    if (thread.status !== 'RESOLVED') active.push(comment);
    threads.set(anchor, active);
  }
  const tabs: GoogleTab[] = [];
  const seen = new Set<string>();
  function visit(source: Fields, depth: number, legacy = false) {
    const properties = fields(source.tabProperties);
    const tabId = text(properties.tabId);
    if ((!legacy && !tabId) || seen.has(tabId) || depth > 32) invalid();
    seen.add(tabId);
    const tab = legacy ? source : fields(source.documentTab);
    const body = fields(tab.body);
    if (!Array.isArray(body.content)) invalid();
    const paragraphs: GoogleParagraph[] = [];
    const context = {
      tab,
      notes: new Map<string, string>(),
      paragraphs,
      comments: commentRanges(tab, tabId, threads),
      counts: new Map<string, number[]>(),
    };
    const doc = schema.nodeFromJSON({
      type: 'doc',
      content: blocks(context, body.content),
    });
    // Multiple paragraphs must never claim the same source text. Conflicting
    // indices would also make the anchor and write ordering ambiguous.
    let last = 0;
    for (const range of paragraphs) {
      if (!range.start || !range.end) continue;
      if (range.start < last) {
        for (const paragraph of paragraphs) invalidOffsets(paragraph);
        break;
      }
      last = range.end;
    }
    doc.check();
    tabs.push({
      id: tabId,
      title: text(properties.title) || google.untitledTab,
      depth,
      content: doc.toJSON(),
      details: pageDetails(tab, context.notes),
      paragraphs,
    });
    for (const child of records(source.childTabs)) visit(child, depth + 1);
  }
  const roots = records(document.tabs);
  if (!roots.length) visit(document, 0, true);
  else for (const root of roots) visit(root, 0);
  return {
    id,
    title: text(document.title) || editor.untitled,
    // Only the inline view has the same indices as batchUpdate.
    revisionId:
      document.suggestionsViewMode &&
      document.suggestionsViewMode !== 'SUGGESTIONS_INLINE'
        ? undefined
        : text(document.revisionId) || undefined,
    tabs,
  };
}
