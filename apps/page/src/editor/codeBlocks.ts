import type { Node } from 'prosemirror-model';
import { fenceLanguage } from '../grading/fences.ts';

export type CodeBlock = { lang: string; text: string };
export type CodeToken = { from: number; to: number; color: string };
export type HighlightCode = (blocks: CodeBlock[]) => Promise<CodeToken[][]>;

// Bound the work for pasted dumps and requests from customized editors.
const maxBlocks = 128;
const maxBlockSize = 32_768;
const maxTotalSize = 100_000;
const maxLanguageSize = 64;
// Applying decorations creates real DOM spans on the main thread.
export const maxCodeTokens = 4096;

export function validCodeBlocks(value: unknown): value is CodeBlock[] {
  if (!Array.isArray(value) || value.length > maxBlocks) return false;
  let total = 0;
  for (const block of value) {
    if (
      typeof block?.lang !== 'string' ||
      block.lang.length > maxLanguageSize ||
      typeof block.text !== 'string' ||
      block.text.length > maxBlockSize
    )
      return false;
    total += block.text.length;
  }
  return total <= maxTotalSize;
}

export function fences(doc: Node) {
  const blocks: { node: Node; pos: number; lang: string }[] = [];
  let remaining = maxTotalSize;
  doc.descendants((node, pos) => {
    if (node.type.name !== 'code_block') return !node.isTextblock;
    const size = node.content.size;
    if (
      !size ||
      size > maxBlockSize ||
      size > remaining ||
      blocks.length >= maxBlocks
    )
      return false;
    const lang = fenceLanguage(node.attrs.info);
    if (
      !lang ||
      lang.length > maxLanguageSize ||
      /^(text|txt|plain|plaintext)$/.test(lang)
    )
      return false;
    blocks.push({ node, pos, lang });
    remaining -= size;
    return false;
  });
  return blocks;
}
