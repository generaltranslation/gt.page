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

function parse(source: string, mode: 'md' | 'mdx' | 'paste') {
  // Ordinary Markdown can contain literal braces and angle brackets. Only
  // recognize expressions in MDX files or alongside clear component syntax.
  if (
    mode === 'mdx' ||
    (mode === 'paste' &&
      /<[A-Z][\w.:-]*(?=[\s/>])|^(?:import|export)\s/m.test(source))
  ) {
    try {
      const tree = fromMarkdown(source, {
        extensions: [...extensions, mdxjs({ addResult: false })],
        mdastExtensions: [...mdastExtensions, mdxFromMarkdown()],
      });
      // An import inside a fenced code example must not turn unrelated
      // Markdown placeholders into executable MDX expressions.
      if (
        mode === 'mdx' ||
        tree.children.some(
          (node) =>
            node.type === 'mdxjsEsm' ||
            node.type === 'mdxJsxFlowElement' ||
            ((node.type === 'paragraph' || node.type === 'heading') &&
              node.children.some((part) => part.type === 'mdxJsxTextElement'))
        )
      )
        return tree;
    } catch (error) {
      if (mode === 'mdx') throw error;
      // A pasted code example or autolink can resemble JSX.
    }
  }
  return fromMarkdown(source, { extensions, mdastExtensions });
}

export function parseMarkdown(input: string, mode: 'md' | 'mdx' | 'paste') {
  const source = input.replace(/\r\n?/g, '\n');
  const { children } = parse(source, mode);

  function raw(node: RootContent) {
    // Only slices from this parser, never offsets supplied by a document.
    const { start, end } = node.position!;
    return source.slice(start.offset, end.offset);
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

  function inline(
    parts: PhrasingContent[],
    marks: readonly Mark[] = []
  ): Node[] {
    return parts.flatMap((part): Node[] => {
      switch (part.type) {
        case 'text':
          return [schema.text(part.value, marks)];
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
      // Inline components, expressions, references and repository images
      // stay visible without evaluating code or fetching the destination.
      const literal = schema.mark('mdx_inline', { html: part.type === 'html' });
      return [schema.text(raw(part), [...marks, literal])];
    });
  }

  function block(node: RootContent): Node {
    switch (node.type) {
      case 'paragraph':
        return schema.node('paragraph', null, inline(node.children));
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
    // Tables, frontmatter, definitions, and MDX modules and components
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
