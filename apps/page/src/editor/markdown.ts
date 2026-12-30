import type { PhrasingContent, RootContent } from 'mdast';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { frontmatterFromMarkdown } from 'mdast-util-frontmatter';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { mdxFromMarkdown } from 'mdast-util-mdx';
import { frontmatter } from 'micromark-extension-frontmatter';
import { gfm } from 'micromark-extension-gfm';
import { mdxjs } from 'micromark-extension-mdxjs';
import type { Mark, Node } from 'prosemirror-model';
import { markdownUrl, safeUrl, schema } from './schema.ts';

const extensions = [frontmatter(), gfm({ singleTilde: false })];
const mdastExtensions = [frontmatterFromMarkdown(), gfmFromMarkdown()];
type Jsx = Extract<
  RootContent,
  { type: 'mdxJsxFlowElement' | 'mdxJsxTextElement' }
>;

function parse(source: string, mode: 'md' | 'mdx' | 'paste') {
  // Ordinary Markdown can contain literal braces and angle brackets. Only
  // recognize expressions in MDX files or alongside clear component syntax.
  if (
    mode === 'mdx' ||
    /<[A-Z][\w.:-]*(?=[\s/>])/.test(source) ||
    (mode === 'paste' && /<>|^(?:import|export)\s/m.test(source))
  ) {
    try {
      const tree = fromMarkdown(source, {
        extensions: [...extensions, mdxjs({ addResult: false })],
        mdastExtensions: [...mdastExtensions, mdxFromMarkdown()],
      });
      // Components can sit inside quotes, lists, formatting or HTML wrappers.
      // Only count parsed syntax, never examples in inline code or fences.
      function hasMdx(node: RootContent): boolean {
        if (node.type === 'mdxjsEsm') return mode === 'paste';
        if (
          node.type === 'mdxJsxFlowElement' ||
          node.type === 'mdxJsxTextElement'
        ) {
          if (node.name ? /^[A-Z]/.test(node.name) : mode === 'paste')
            return true;
        }
        return 'children' in node && node.children.some(hasMdx);
      }
      if (mode === 'mdx' || tree.children.some(hasMdx)) return tree;
    } catch (error) {
      if (mode === 'mdx') throw error;
      // A code example or autolink can resemble JSX.
    }
  }
  return fromMarkdown(source, { extensions, mdastExtensions });
}

export function parseMarkdown(
  input: string,
  mode: 'md' | 'mdx' | 'paste' | 'source',
  onBlock?: (position: NonNullable<RootContent['position']>) => void
) {
  const source = input.replace(/\r\n?/g, '\n');
  const { children } = parse(source, mode === 'source' ? 'mdx' : mode);

  function raw(node: RootContent) {
    // Only slices from this parser, never offsets supplied by a document.
    const { start, end } = node.position!;
    return source.slice(start.offset, end.offset);
  }

  function tags(node: Jsx) {
    const { start, end } = node.position!;
    // Skip over the parsed attributes. Strings, spreads and expressions can
    // contain any number of '>' characters, including arrow functions.
    const afterProps =
      node.attributes.at(-1)?.position?.end.offset ?? start.offset;
    const openEnd = source.indexOf('>', afterProps) + 1;
    const closeStart =
      openEnd === end.offset
        ? openEnd
        : source.lastIndexOf('</', end.offset! - 1);
    return {
      name: node.name ?? '',
      open: source.slice(start.offset, openEnd),
      close: source.slice(closeStart, end.offset),
      compact: start.line === end.line,
      indented:
        start.line !== end.line &&
        node.children[0]?.position?.start.column === start.column + 2,
    };
  }

  function formatted(node: RootContent) {
    // GitHub also links bare emails and URLs, which occur in ordinary prose.
    if (node.type === 'paragraph')
      return node.children.some((part) => {
        if (part.type === 'link')
          return !!part.position && /^(?:<|\[)/.test(raw(part));
        return (
          part.type !== 'text' && part.type !== 'html' && part.type !== 'break'
        );
      });
    if (node.type === 'code') return /^ *(`{3,}|~{3,})/.test(raw(node));
    return node.type !== 'html';
  }
  if (mode === 'paste' && !children.some(formatted)) return;
  if (onBlock) {
    for (const child of children) onBlock(child.position!);
  }

  function inline(
    parts: PhrasingContent[],
    marks: readonly Mark[] = []
  ): Node[] {
    return parts.flatMap((part): Node[] => {
      switch (part.type) {
        case 'text':
          return [schema.text(part.value, marks)];
        case 'mdxJsxTextElement':
          return [
            schema.node('mdx_span', tags(part), inline(part.children), marks),
          ];
        case 'break':
          return [schema.node('hard_break', null, undefined, marks)];
        case 'inlineCode':
          return [schema.text(part.value, [...marks, schema.mark('code')])];
        case 'emphasis':
        case 'strong':
        case 'delete': {
          const name = { emphasis: 'em', strong: 'strong', delete: 'strike' }[
            part.type
          ];
          return inline(part.children, schema.mark(name).addToSet(marks));
        }
        case 'link': {
          if (!markdownUrl(part.url)) return inline(part.children, marks);
          const link = schema.mark('link', {
            href: part.url,
            title: part.title,
          });
          return inline(part.children, link.addToSet(marks));
        }
        case 'image':
          if (!markdownUrl(part.url) && !safeUrl(part.url, true))
            return part.alt ? [schema.text(part.alt, marks)] : [];
          break;
      }
      // Expressions, references and repository images
      // stay visible without evaluating code or fetching the destination.
      const literal = schema.mark('mdx_inline', { html: part.type === 'html' });
      return [schema.text(raw(part), [...marks, literal])];
    });
  }

  // Consecutive <Tab>text</Tab> elements without blank lines between
  // them arrive as inline siblings in a single Markdown paragraph.
  function componentChildren(parts: PhrasingContent[]) {
    const children = parts.filter(
      (part) => part.type !== 'text' || part.value.trim()
    );
    if (
      children.length &&
      children.every((part) => part.type === 'mdxJsxTextElement')
    )
      return children.map(component);
  }

  function component(node: Jsx): Node {
    const attrs = tags(node);
    let content: Node[];
    if (!attrs.close) content = [];
    else if (node.type === 'mdxJsxFlowElement') {
      content = node.children.flatMap((child) =>
        child.type === 'paragraph'
          ? (componentChildren(child.children) ?? block(child))
          : block(child)
      );
    } else {
      content = componentChildren(node.children) ?? [
        schema.node('paragraph', null, inline(node.children)),
      ];
    }
    if (!content.length && attrs.close) content.push(schema.node('paragraph'));
    if (
      content.length &&
      (content.length > 1 || content[0]?.type !== schema.nodes.paragraph)
    )
      attrs.compact = false;
    return schema.node('mdx_component', attrs, content);
  }

  function block(node: RootContent): Node {
    switch (node.type) {
      case 'mdxJsxFlowElement':
        return component(node);
      case 'paragraph': {
        const [first] = node.children;
        // The source dialog inlines local images so a component remains one
        // element. Remote links stay inert, including in edited source.
        if (
          mode === 'source' &&
          node.children.length === 1 &&
          first?.type === 'image' &&
          safeUrl(first.url, true)
        )
          return schema.node('image', {
            src: first.url,
            alt: first.alt,
            title: first.title,
          });
        if (node.children.length === 1 && first?.type === 'mdxJsxTextElement')
          return component(first);
        return schema.node('paragraph', null, inline(node.children));
      }
      case 'heading':
        return schema.node(
          'heading',
          { level: node.depth },
          inline(node.children)
        );
      case 'thematicBreak':
        return schema.node('horizontal_rule');
      case 'blockquote':
        return schema.node(
          'blockquote',
          null,
          node.children.length
            ? node.children.map(block)
            : schema.node('paragraph')
        );
      case 'code': {
        const info = [node.lang, node.meta].filter(Boolean).join(' ');
        return schema.node(
          'code_block',
          { info },
          node.value ? schema.text(node.value) : undefined
        );
      }
      case 'list':
        return schema.node(
          node.ordered ? 'ordered_list' : 'bullet_list',
          node.ordered ? { order: node.start ?? 1 } : null,
          node.children.map(block)
        );
      case 'listItem': {
        const [first, ...rest] = node.children;
        const paragraph = first?.type === 'paragraph';
        const items = paragraph ? inline(first.children) : [];
        if (node.checked != null)
          items.unshift(
            schema.text(node.checked ? '[x] ' : '[ ] ', [
              schema.mark('mdx_inline'),
            ])
          );
        return schema.node('list_item', null, [
          schema.node('paragraph', null, items),
          ...(paragraph ? rest : node.children).map(block),
        ]);
      }
      case 'definition':
        if (!markdownUrl(node.url) && !safeUrl(node.url, true))
          return schema.node('paragraph', null, schema.text(raw(node)));
        break;
    }
    // Tables, frontmatter, definitions, and MDX modules
    // remain editable verbatim, including their original delimiters.
    return schema.node(
      'mdx_block',
      { html: node.type === 'html' },
      schema.text(raw(node))
    );
  }

  return schema.node(
    'doc',
    { format: 'mdx' },
    children.length ? children.map(block) : schema.node('paragraph')
  );
}

// The prefix keeps a single JSX element in inline context, even when it
// would otherwise parse as a block. Never accept a second element or prose.
export function parseJsxSpan(input: string): Node | undefined {
  try {
    const parsed = parseMarkdown('x ' + input.trim(), 'mdx');
    if (parsed?.childCount !== 1) return;
    const line = parsed.firstChild!;
    if (
      line.childCount === 2 &&
      line.firstChild?.text === 'x ' &&
      line.lastChild?.type === schema.nodes.mdx_span
    )
      return line.lastChild;
  } catch {
    // Leave incomplete input in the source editor.
  }
}

// Older documents stored components as verbatim blocks and inline marks.
// Upgrade only complete elements. Keep untouched nodes and raw source intact.
export function upgradeJsx(doc: Node): Node {
  if (doc.attrs.format !== 'mdx') return doc;
  function update(node: Node): Node {
    if (node.type === schema.nodes.mdx_block) {
      if (!node.attrs.html && node.textContent.trimStart().startsWith('<')) {
        try {
          const body = parseMarkdown(node.textContent, 'mdx');
          if (
            body?.childCount === 1 &&
            body.firstChild?.type === schema.nodes.mdx_component
          )
            return body.firstChild;
        } catch {
          // The user may still be writing JSX.
        }
      }
      return node;
    }
    if (node.isText) {
      const mark = schema.marks.mdx_inline.isInSet(node.marks);
      if (mark && !mark.attrs.html && node.text?.startsWith('<')) {
        const span = parseJsxSpan(node.text);
        if (span) return span.mark(mark.removeFromSet(node.marks));
      }
      return node;
    }
    if (
      node.type === schema.nodes.mdx_component ||
      node.type === schema.nodes.mdx_span
    )
      return node;
    let content = node.content;
    node.forEach((child, _, index) => {
      const next = update(child);
      if (next !== child) content = content.replaceChild(index, next);
    });
    return node.copy(content);
  }
  return update(doc);
}
