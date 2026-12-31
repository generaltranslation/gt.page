import { markdownFile } from './markdownAddress.ts';
import { starters } from './messages.en-US.ts';
import { libraryErrors } from './errors.ts';
import { documentName } from './documentName.ts';
import { editor } from '../editor/messages.en-US.ts';
import { locale, UserError } from '../editor/locale.ts';
import { isBlankPage } from '../editor/pageDocument.ts';
import type { PageDocument, StoredDocument } from './storage';
import { schema, serialize, type DocumentContent } from '../editor/schema.ts';

// Saved editor builds also use this version. Older schemas cannot open
// structured JSX nodes, but their original MDX source nodes remain valid.
export const documentVersion = 4;

const p = (text: string) => ({
  type: 'paragraph',
  content: text ? [{ type: 'text', text }] : [],
});
const titleBlock = (text: string) => ({ ...p(text), type: 'title' });
const h = (text: string) => ({
  ...p(text),
  type: 'heading',
  attrs: { level: 2 },
});
function newIdentity() {
  const now = Date.now();
  return { id: crypto.randomUUID(), createdAt: now, updatedAt: now };
}
export function makeDocument(
  title = '',
  content: PageDocument['content'] = { type: 'doc', content: [p('')] }
): PageDocument {
  return { ...newIdentity(), formatVersion: documentVersion, title, content };
}

// The fallback name also appears on pages with images or other non-text content.
export function isBlankDraft(doc: StoredDocument) {
  return (
    !doc.title?.trim() &&
    !doc.importFormat &&
    !doc.markdownUrl &&
    !doc.githubUrl &&
    !doc.githubTarget &&
    doc.content.attrs?.format !== 'mdx' &&
    isBlankPage(doc.content)
  );
}

// Older drafts, snapshots and backups kept the visible first line outside
// the body. Preserve it once as editable text, independent of later renames.
export function readDocument(doc: StoredDocument): PageDocument {
  const { formatVersion, title = '', content } = doc;
  if (
    typeof title !== 'string' ||
    (formatVersion !== undefined &&
      formatVersion !== 2 &&
      formatVersion !== 3 &&
      formatVersion !== documentVersion) ||
    content.type !== 'doc' ||
    !Array.isArray(content.content) ||
    !content.content.length
  )
    throw new UserError(libraryErrors.invalidDocument);
  return {
    ...doc,
    formatVersion: documentVersion,
    title,
    content:
      formatVersion === undefined && title.trim()
        ? { type: 'doc', content: [titleBlock(title), ...content.content] }
        : content,
  };
}

export const sample = {
  type: 'doc',
  content: [
    titleBlock(starters.title),
    {
      type: 'image',
      attrs: {
        src: '/landscape.svg',
        alt: starters.alt,
      },
    },
    p(starters.opening),
    h(starters.landscape),
    p(starters.paths),
    p(starters.map),
    h(starters.travel),
    p(starters.grandmother),
    p(starters.sunset),
    h(starters.translation),
    p(starters.meaning),
    p(starters.ending),
  ],
};
export const sampleTitle = starters.title;
export function starterDocs() {
  const docs = [
    makeDocument(),
    makeDocument(sampleTitle, sample),
    makeDocument(starters.notes, {
      type: 'doc',
      content: [
        titleBlock(starters.notes),
        h(starters.ridge),
        p(starters.snow),
        h(starters.questions),
        {
          type: 'bullet_list',
          content: [starters.stream, starters.road, starters.pass].map(
            (text) => ({ type: 'list_item', content: [p(text)] })
          ),
        },
      ],
    }),
    makeDocument(starters.welcome, {
      type: 'doc',
      content: [
        titleBlock(starters.welcome),
        h(starters.writing),
        p(starters.write),
        h(starters.checks),
        p(starters.rules),
        h(starters.storage),
        p(starters.local),
      ],
    }),
  ];
  return docs.map((doc, i) => ({
    ...doc,
    updatedAt: doc.updatedAt - i * 1000,
  }));
}
export function plaintext(doc: PageDocument) {
  const body = schema.nodeFromJSON(doc.content);
  return body.textBetween(0, body.content.size, '\n\n', (node) =>
    node.type.name === 'hard_break' ? '\n' : ''
  );
}
function markdownFormat(filename: string) {
  return /\.mdx$/i.test(filename) ? 'mdx' : 'md';
}

// Components and expressions in tags need MDX. Markdown allows plain HTML.
function isJsx({ type, attrs }: DocumentContent) {
  return (
    (type === 'mdx_component' || type === 'mdx_span') &&
    (!/^[a-z][a-z\d-]*$/.test(String(attrs?.name)) ||
      String(attrs?.open).includes('{'))
  );
}

function findJsx(node: DocumentContent): boolean {
  return isJsx(node) || !!node.content?.some(findJsx);
}

// Edits replace the content, so each version only needs one search.
const jsxContent = new WeakMap<DocumentContent, boolean>();
function hasJsx(content: DocumentContent) {
  let found = jsxContent.get(content);
  if (found === undefined) {
    found = findJsx(content);
    jsxContent.set(content, found);
  }
  return found;
}

// Markdown and MDX share the editing schema. Keep the original file type
// separate, including for older GitHub drafts that only have a source URL.
// A Markdown file counts as MDX while it contains JSX.
export function documentFormat(doc: PageDocument, githubName?: string) {
  const file = githubName ? markdownFormat(githubName) : doc.importFormat;
  if (file === 'mdx') return 'mdx';
  if (file === 'md') return hasJsx(doc.content) ? 'mdx' : 'md';
  if (doc.content.attrs?.format === 'mdx') return 'mdx';
  if (doc.importFormat === 'txt') return 'txt';
}

export async function readMarkdownFile(
  filename: string,
  text: string
): Promise<PageDocument> {
  const { parseMarkdown } = await import('../editor/markdown.ts');
  const importFormat = markdownFormat(filename);
  const body = parseMarkdown(text, importFormat);
  if (!body) throw new UserError(libraryErrors.invalidDocument);
  return {
    ...makeDocument(filename.replace(/\.[^.]+$/, ''), body.toJSON()),
    importFormat,
  };
}

export async function readFile(file: File): Promise<PageDocument> {
  const text = await file.text();
  if (markdownFile(file.name)) return readMarkdownFile(file.name, text);
  if (!file.name.toLowerCase().endsWith('.json'))
    return {
      ...makeDocument(file.name.replace(/\.[^.]+$/, ''), {
        type: 'doc',
        content: text.split(/\r?\n/).map(p),
      }),
      importFormat: 'txt',
    };
  const { formatVersion, title, content, importFormat } = JSON.parse(text);
  const knownFormat =
    importFormat === 'md' || importFormat === 'mdx' || importFormat === 'txt';
  const body = schema.nodeFromJSON(content);
  body.check();
  return readDocument({
    ...newIdentity(),
    ...(knownFormat ? { importFormat } : {}),
    formatVersion,
    title,
    content: body.toJSON(),
  });
}
async function landscapeUri() {
  const response = await fetch('/landscape.svg');
  if (!response.ok) throw new UserError(libraryErrors.exportImage);
  return 'data:image/svg+xml;base64,' + btoa(await response.text());
}
const exportTypes = {
  html: 'text/html',
  md: 'text/markdown;charset=utf-8',
  mdx: 'text/mdx;charset=utf-8',
  json: 'application/json',
  txt: 'text/plain',
};
export async function sourceText(doc: PageDocument, format: 'md' | 'mdx') {
  const { markdown } = await import('./markdown.ts');
  return markdown(doc, landscapeUri, format);
}

export async function copyMdx(doc: PageDocument) {
  // Start the clipboard write during the click, even if the exporter still
  // needs to load or embed the sample illustration.
  const text = sourceText(doc, 'mdx');
  if (
    typeof ClipboardItem !== 'undefined' &&
    typeof navigator.clipboard.write === 'function'
  ) {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/plain': text.then(
          (value) => new Blob([value], { type: 'text/plain' })
        ),
      }),
    ]);
  } else {
    await navigator.clipboard.writeText(await text);
  }
}

export async function download(
  doc: PageDocument,
  format: keyof typeof exportTypes
) {
  const source = format === 'md' || format === 'mdx';
  const title = documentName(doc);
  const name =
    (source ? title.replace(/\.(?:mdx?|markdown)$/i, '') : title) ||
    editor.untitled;
  let result = '';
  if (format === 'json') result = JSON.stringify(doc, null, 2);
  if (format === 'txt') result = plaintext(doc);
  if (source) result = await sourceText(doc, format);
  if (format === 'html') {
    const title = document.createElement('title');
    title.textContent = name;
    let html = serialize(schema.nodeFromJSON(doc.content));
    if (html.includes('src="/landscape.svg"')) {
      html = html.replaceAll(
        'src="/landscape.svg"',
        'src="' + (await landscapeUri()) + '"'
      );
    }
    result =
      '<!doctype html><html lang="' +
      locale +
      '"><meta charset="utf-8">' +
      title.outerHTML +
      '<style>body{font:17px/1.7 system-ui;max-width:680px;margin:60px auto;padding:0 20px}img{max-width:100%;height:auto}h1,h2{line-height:1.2;letter-spacing:-.03em}</style>' +
      html;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([result], { type: exportTypes[format] })
  );
  link.download = name + '.' + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
