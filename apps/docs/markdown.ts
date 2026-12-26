// Parse and highlight the repository's Markdown at build time.
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmTableFromMarkdown } from 'mdast-util-gfm-table';
import { gfmTable } from 'micromark-extension-gfm-table';
import { toString } from 'mdast-util-to-string';
import hljs from 'highlight.js/lib/core';
import typescript from 'highlight.js/lib/languages/typescript';
import javascript from 'highlight.js/lib/languages/javascript';
import bash from 'highlight.js/lib/languages/bash';

hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('bash', bash);

export function compileGuide(markdown: string) {
  const { children } = fromMarkdown(markdown, {
    extensions: [gfmTable()],
    mdastExtensions: [gfmTableFromMarkdown()],
  });
  const [heading, intro, ...body] = children;
  if (
    heading?.type !== 'heading' ||
    heading.depth !== 1 ||
    intro?.type !== 'paragraph'
  ) {
    throw new Error('Start each guide with a title and a short description.');
  }
  const sections: { id: string; title: string; text: string }[] = [];
  for (const node of body) {
    if (node.type === 'heading' && node.depth === 2) {
      const title = toString(node);
      const id = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      if (!id || sections.some((s) => s.id === id))
        throw new Error('Invalid or repeated heading: ' + title);
      node.data = { id };
      sections.push({ id, title, text: '' });
    } else {
      const section = sections.at(-1);
      if (section && node.type !== 'code') section.text += ' ' + toString(node);
    }
    if (node.type === 'code' && node.lang && hljs.getLanguage(node.lang)) {
      node.data = {
        highlight: hljs.highlight(node.value, { language: node.lang }).value,
      };
    }
  }
  return {
    title: toString(heading),
    description: toString(intro),
    sections,
    markdown,
    body,
  };
}

declare module 'mdast' {
  interface HeadingData {
    id?: string;
  }
  interface CodeData {
    highlight?: string;
  }
}
