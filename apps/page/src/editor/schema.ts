import {
  Schema,
  DOMSerializer,
  type NodeSpec,
  type MarkSpec,
  type Node as DocNode,
} from 'prosemirror-model';
import {
  schema as basic,
  type marks as basicMarks,
  type nodes as basicNodes,
} from 'prosemirror-schema-basic';
import { addListNodes } from 'prosemirror-schema-list';
import { editorErrors } from './errors.ts';
import { formatMessage } from './locale.ts';

export type PageDetail = { label: string; text: string; header: boolean };
export type DocumentContent = {
  type: string;
  text?: string;
  attrs?: { level?: number; [name: string]: unknown };
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: DocumentContent[];
};

export const minFontSize = 1;
export const maxFontSize = 400;

export function isFontSize(value: unknown): value is number {
  return (
    typeof value === 'number' && value >= minFontSize && value <= maxFontSize
  );
}

export function pixelsToPoints(px: number) {
  return Number(((px * 72) / 96).toFixed(2));
}

export function safeUrl(url: string, image = false) {
  if (image)
    return (
      url === '/landscape.svg' ||
      /^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(url)
    );
  return /^(?:https?:\/\/|mailto:)/i.test(url);
}

// Repository links and anchors are useful in source. Never resolve them
// against the editor's origin or use them to load remote images.
export function markdownUrl(url: string) {
  if (safeUrl(url)) return true;
  const relative = url.replace(/\s/g, '');
  return !!relative && !/^(?:[a-z][\w+.-]*:|[\\/]{2})/i.test(relative);
}

// Docs supplies short-lived, account-specific image links. Only the connected
// editor renders them. Clipboard and export serializers use the alt text.
export function safeGoogleImage(url: string) {
  if (typeof url !== 'string' || !URL.canParse(url)) return false;
  const { protocol, hostname, username, password, port } = new URL(url);
  return (
    protocol === 'https:' &&
    !username &&
    !password &&
    !port &&
    /(^|\.)googleusercontent\.com$/i.test(hostname)
  );
}

export function googleImageView(node: DocNode) {
  const dom = document.createElement('img');
  dom.className = 'google-image';
  dom.draggable = false;
  dom.referrerPolicy = 'no-referrer';
  dom.alt = String(node.attrs.alt);
  if (safeGoogleImage(node.attrs.src)) dom.src = node.attrs.src;
  const width = node.attrs.width;
  if (Number.isFinite(width) && width > 0)
    dom.style.width = Math.min(2000, width) + 'px';
  return { dom };
}

function annotation(name: string): MarkSpec {
  return {
    attrs: { id: { default: '', validate: 'string' } },
    inclusive: false,
    excludes: '',
    toDOM: (mark) => [
      'span',
      {
        class: name,
        'data-comment': name === 'google-comment' ? mark.attrs.id : null,
      },
      0,
    ],
  };
}

// Raw HTML from Markdown needs different escaping on MDX export than JSX.
const sourceAttrs = { html: { default: false, validate: 'boolean' } };
const sourceDOM = (el: HTMLElement) => ({ html: el.dataset.mdx === 'html' });

// Imported names and attributes are source text, never DOM instructions.
// Fixed elements and data attributes also preserve JSX on internal copies.
function jsxElement(inline: boolean): NodeSpec {
  const tag = inline ? 'span' : 'div';
  return {
    inline,
    group: inline ? 'inline' : 'block',
    content: inline ? 'inline*' : 'block*',
    defining: true,
    isolating: true,
    attrs: {
      name: { validate: 'string' },
      open: { validate: 'string' },
      close: { validate: 'string' },
      compact: { default: false, validate: 'boolean' },
      indented: { default: false, validate: 'boolean' },
    },
    parseDOM: [
      {
        tag: tag + '[data-jsx][data-open][data-close]',
        getAttrs: ({ dataset }) => ({
          name: dataset.jsx,
          open: dataset.open,
          close: dataset.close,
          compact: dataset.compact !== undefined,
          indented: dataset.indented !== undefined,
        }),
      },
    ],
    toDOM: ({ attrs }) => [
      tag,
      {
        'data-jsx': attrs.name,
        'data-open': attrs.open,
        'data-close': attrs.close,
        'data-compact': attrs.compact ? '' : null,
        'data-indented': attrs.indented ? '' : null,
      },
      0,
    ],
  };
}

const nodes = addListNodes(basic.spec.nodes, 'paragraph block*', 'block')
  // Keep the format in the undoable document, including snapshots and copies.
  .update('doc', {
    ...basic.spec.nodes.get('doc'),
    attrs: {
      format: {
        default: 'page',
        validate(value: unknown) {
          if (value !== 'page' && value !== 'mdx')
            throw new RangeError(editorErrors.invalidFormat);
        },
      },
    },
  })
  .update('code_block', {
    ...basic.spec.nodes.get('code_block'),
    attrs: { info: { default: '', validate: 'string' } },
    parseDOM: [
      {
        tag: 'pre',
        preserveWhitespace: 'full',
        getAttrs: (el) => ({ info: el.dataset.info ?? '' }),
      },
    ],
    toDOM: (node) => [
      'pre',
      { 'data-info': node.attrs.info || null },
      ['code', 0],
    ],
  })
  .addToEnd('mdx_component', jsxElement(false))
  .addToEnd('mdx_span', jsxElement(true))
  // Preserve constructs outside the rich text schema as editable, inert source.
  .addToEnd('mdx_block', {
    ...basic.spec.nodes.get('code_block'),
    attrs: sourceAttrs,
    parseDOM: [
      {
        tag: 'pre[data-mdx]',
        priority: 60,
        preserveWhitespace: 'full',
        getAttrs: sourceDOM,
      },
    ],
    toDOM: (node) => [
      'pre',
      { 'data-mdx': node.attrs.html ? 'html' : '' },
      ['code', 0],
    ],
  })
  // A title is an optional text style. Paragraph remains the default block.
  .addToEnd('title', {
    group: 'block',
    content: 'inline*',
    defining: true,
    parseDOM: [{ tag: 'h1.doc-title', priority: 60 }],
    toDOM: () => ['h1', { class: 'doc-title' }, 0],
  })
  .addToEnd('google_table', {
    group: 'block',
    content: 'google_row+',
    isolating: true,
    toDOM: () => ['table', ['tbody', 0]],
  })
  .addToEnd('google_row', {
    content: 'google_cell*',
    toDOM: () => ['tr', 0],
  })
  .addToEnd('google_cell', {
    content: 'block+',
    isolating: true,
    attrs: {
      colspan: { default: 1, validate: 'number' },
      rowspan: { default: 1, validate: 'number' },
    },
    toDOM: (node) => [
      'td',
      { colspan: node.attrs.colspan, rowspan: node.attrs.rowspan },
      0,
    ],
  })
  .addToEnd('google_image', {
    inline: true,
    group: 'inline',
    atom: true,
    attrs: {
      src: { default: '', validate: 'string' },
      alt: { default: '', validate: 'string' },
      id: { default: '', validate: 'string' },
      width: { default: null },
      height: { default: null },
    },
    toDOM: (node) => ['span', String(node.attrs.alt)],
  })
  .addToEnd('google_object', {
    inline: true,
    group: 'inline',
    atom: true,
    attrs: {
      id: { default: '', validate: 'string' },
      label: { default: '', validate: 'string' },
    },
    toDOM: (node) => [
      'span',
      { class: 'google-object' },
      String(node.attrs.label),
    ],
  })
  .update('heading', {
    ...basic.spec.nodes.get('heading'),
    attrs: {
      level: {
        default: 1,
        validate(level: number) {
          if (!Number.isInteger(level) || level < 1 || level > 6)
            throw new RangeError(editorErrors.invalidHeading);
        },
      },
    },
  })
  .update('image', {
    ...basic.spec.nodes.get('image'),
    inline: false,
    group: 'block',
    draggable: true,
    parseDOM: [
      {
        tag: 'img[src]',
        getAttrs: (el) => {
          const src = el.getAttribute('src')!;
          return safeUrl(src, true)
            ? { src, alt: el.getAttribute('alt') }
            : false;
        },
      },
    ],
    toDOM(node) {
      return [
        'img',
        {
          src: safeUrl(node.attrs.src, true) ? node.attrs.src : '',
          alt: node.attrs.alt ?? '',
        },
      ];
    },
  });
const marks = basic.spec.marks
  .addToEnd('mdx_inline', {
    inclusive: false,
    attrs: sourceAttrs,
    parseDOM: [{ tag: 'code[data-mdx]', priority: 60, getAttrs: sourceDOM }],
    toDOM: (mark) => ['code', { 'data-mdx': mark.attrs.html ? 'html' : '' }, 0],
  })
  .addToEnd('font_size', {
    attrs: {
      pt: {
        validate(value: unknown) {
          if (!isFontSize(value))
            throw new RangeError(
              formatMessage(editorErrors.invalidFontSize, {
                min: minFontSize,
                max: maxFontSize,
              })
            );
        },
      },
    },
    parseDOM: [
      {
        style: 'font-size',
        getAttrs(value) {
          const match = /^(\d+(?:\.\d+)?)(pt|px)$/i.exec(value);
          if (!match) return false;
          const size = Number(match[1]);
          const pt =
            match[2]?.toLowerCase() === 'px' ? pixelsToPoints(size) : size;
          return isFontSize(pt) ? { pt } : false;
        },
      },
    ],
    toDOM: (mark) => [
      'span',
      { style: 'font-size: ' + mark.attrs.pt + 'pt' },
      0,
    ],
  })
  .addToEnd('google_insert', annotation('google-insert'))
  .addToEnd('google_delete', annotation('google-delete'))
  .addToEnd('google_comment', annotation('google-comment'))
  .addBefore('code', 'underline', {
    parseDOM: [{ tag: 'u' }, { style: 'text-decoration=underline' }],
    toDOM: () => ['u', 0],
  })
  .addBefore('code', 'strike', {
    parseDOM: [{ tag: 's' }, { tag: 'del' }],
    toDOM: () => ['s', 0],
  })
  .update('link', {
    ...basic.spec.marks.get('link'),
    toDOM(mark) {
      return [
        'a',
        {
          href: safeUrl(mark.attrs.href) ? mark.attrs.href : null,
          rel: 'noopener noreferrer',
        },
        0,
      ];
    },
  });
export type NodeName =
  | keyof typeof basicNodes
  | 'mdx_block'
  | 'mdx_component'
  | 'mdx_span'
  | 'title'
  | 'bullet_list'
  | 'ordered_list'
  | 'google_table'
  | 'google_row'
  | 'google_cell'
  | 'google_image'
  | 'google_object'
  | 'list_item';
export type MarkName =
  | keyof typeof basicMarks
  | 'mdx_inline'
  | 'font_size'
  | 'underline'
  | 'strike'
  | 'google_insert'
  | 'google_delete'
  | 'google_comment';
export const schema = new Schema<NodeName, MarkName>({ nodes, marks });

export function serialize(node: DocNode) {
  const root = document.createElement('div');
  root.append(DOMSerializer.fromSchema(schema).serializeFragment(node.content));
  return root.innerHTML;
}
