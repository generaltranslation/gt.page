import { fromMarkdown } from 'mdast-util-from-markdown';
import { mdxFromMarkdown } from 'mdast-util-mdx';
import { mdxjs } from 'micromark-extension-mdxjs';
import type { Node } from 'prosemirror-model';

type Literal = string | boolean | number;
type Props = Readonly<Record<string, Literal | undefined>>;
const options = {
  extensions: [mdxjs({ addResult: true })],
  mdastExtensions: [mdxFromMarkdown()],
};

// Parse only the tag. Keep offsets for tab edits, but never evaluate JSX,
// spreads, or JavaScript expressions, or retain the AST in a document.
export function tagAttributes({ attrs }: Node) {
  try {
    const { children } = fromMarkdown(attrs.open + '\n' + attrs.close, options);
    const tag = children[0];
    if (
      children.length !== 1 ||
      tag?.type !== 'mdxJsxFlowElement' ||
      tag.name !== attrs.name ||
      tag.children.length
    )
      return;

    return tag.attributes.map((attr) => {
      if (attr.type === 'mdxJsxExpressionAttribute') return;
      const { name, value, position } = attr;
      const from = position?.start.offset;
      const to = position?.end.offset;
      let literal: Literal | string[] | undefined;
      if (value == null) literal = true;
      else if (typeof value === 'string') literal = value;
      else {
        const statement = value.data?.estree?.body[0];
        const expr =
          statement?.type === 'ExpressionStatement'
            ? statement.expression
            : undefined;
        if (expr?.type === 'Literal') {
          const text = expr.value;
          if (
            typeof text === 'string' ||
            typeof text === 'boolean' ||
            (typeof text === 'number' && Number.isFinite(text))
          )
            literal = text;
        } else if (name === 'items' && expr?.type === 'ArrayExpression') {
          const items = expr.elements.map((item) =>
            item?.type === 'Literal' ? item.value : null
          );
          if (items.every((item) => typeof item === 'string')) literal = items;
        }
      }
      return { name, from, to, value: literal };
    });
  } catch {
    // A malformed stored tag can still be inspected in source.
    return;
  }
}

// ProseMirror keeps the attrs object when editing a component's children.
const cache = new WeakMap<Node['attrs'], Props>();

export function readProps(node: Node): Props {
  const cached = cache.get(node.attrs);
  if (cached) return cached;
  const props: Record<string, Literal> = Object.create(null);
  const attrs = tagAttributes(node);
  // A spread can supply arbitrary values. Ignore ambiguous keys as well.
  if (attrs?.every((attr) => attr !== undefined)) {
    const seen = new Set(['__proto__', 'constructor', 'prototype']);
    for (const { name, value } of attrs) {
      if (seen.has(name)) delete props[name];
      else if (value !== undefined && !Array.isArray(value))
        props[name] = value;
      seen.add(name);
    }
  }
  cache.set(node.attrs, Object.freeze(props));
  return props;
}

export function attribute(name: string, label: string) {
  const value = label
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
  return name + '="' + value + '"';
}
