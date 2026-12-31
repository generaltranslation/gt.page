import type { Node } from 'prosemirror-model';
import { markdownUrl, safeUrl } from './schema.ts';
import { attribute, readProps, tagAttributes } from './mdxProps.ts';

function text(value: unknown) {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function tone(type: unknown): 'info' | 'tip' | 'success' | 'warning' | 'error' {
  switch (type) {
    case 'warn':
    case 'warning':
      return 'warning';
    case 'error':
    case 'success':
    case 'tip':
      return type;
    default:
      return 'info';
  }
}

// Resolve relative destinations only against the imported document. A local
// draft has no base, and the editor's own address is never a fallback.
function destination(raw: unknown, source?: string) {
  const value = text(raw)?.trim();
  if (!value || /^[\\/]{2}/.test(value)) return;
  const url = URL.parse(value, source);
  if (url && url.protocol === 'https:' && !url.username && !url.password)
    return url.href;
}

// The editor opens relative links, so keep them as written.
function cardLink(raw: unknown) {
  const value = text(raw)?.trim();
  if (value && !safeUrl(value) && markdownUrl(value)) return value;
  return destination(value);
}

const groupItems = {
  Files: ['File', 'Folder'],
  Accordions: ['Accordion'],
  Cards: ['Card'],
};

export function docsBlock(node: Node, source?: string) {
  if (node.type.name !== 'mdx_component') return;
  const kind: string = node.attrs.name;
  const props = readProps(node);
  const title = text(props.title);
  const name = text(props.name);
  switch (kind) {
    case 'Files':
    case 'Accordions':
    case 'Cards': {
      // A familiar container name alone doesn't tell us how to lay out
      // custom children. Keep mixed and empty groups in the JSX editor.
      const items = groupItems[kind];
      if (
        node.childCount &&
        node.children.every(
          (child) =>
            child.type === node.type && items.includes(child.attrs.name)
        )
      )
        return { kind, gutter: true };
      return;
    }
    case 'Card':
      if (title)
        return {
          kind,
          label: title,
          description: text(props.description),
          href: cardLink(props.href),
        };
      return;
    case 'Folder':
    case 'Accordion': {
      const label = kind === 'Folder' ? name : title;
      if (label)
        return { kind, label, defaultOpen: props.defaultOpen === true };
      return;
    }
    case 'File':
      if (name) return { kind, label: name };
      return;
    case 'Callout':
      if (title || node.childCount)
        return { kind, tone: tone(props.type), label: title };
      return;
    case 'Video': {
      const src = destination(props.src, source);
      if (src) return { kind, src, gutter: true };
      return;
    }
  }
}

// Replace just the literal the reader displayed. Other JSX, including any
// expressions and whitespace around the attribute, stays in the source.
export function editItem(
  node: Node,
  value: string,
  key: 'label' | 'description' = 'label'
) {
  const block = docsBlock(node);
  if (!block?.[key] || !value.trim() || /[\p{Cc}]/u.test(value)) return;
  const field =
    key === 'description'
      ? key
      : block.kind === 'File' || block.kind === 'Folder'
        ? 'name'
        : 'title';
  const target = tagAttributes(node)?.find((attr) => attr?.name === field);
  if (
    target?.from === undefined ||
    target.to === undefined ||
    target.value !== block[key]
  )
    return;
  const { open } = node.attrs;
  return (
    open.slice(0, target.from) + attribute(field, value) + open.slice(target.to)
  );
}
