import { locale } from '../editor/locale.ts';
import { editor } from '../editor/messages.en-US.ts';
import type { DocumentContent } from '../editor/schema';
import type { PageDocument } from './storage';

const openingWords = 6;
const maxLength = 80;
const suggestions = new WeakMap<DocumentContent, string>();
let graphemes: Intl.Segmenter | undefined;

function firstLine(block: DocumentContent) {
  const text = block.content
    ?.map((part) => (part.type === 'hard_break' ? '\n' : part.text))
    .join('')
    .trimStart();
  const line = text?.split(/[\r\n]/, 1)[0] ?? '';
  const full = block.type === 'title' || block.type === 'heading';
  return line
    .trimEnd()
    .split(/\s+/, full ? undefined : openingWords)
    .join(' ');
}

function shorten(name: string) {
  if (name.length <= maxLength) return name;
  const space = name.lastIndexOf(' ', maxLength);
  if (space > 0) return name.slice(0, space);
  // An unbroken line can be a URL or text in a script without spaces.
  graphemes ??= new Intl.Segmenter(locale);
  return name.slice(0, graphemes.segment(name).containing(maxLength)?.index);
}

// Keep the saved title empty until Rename. The header, library and dialogs
// can share a suggestion for the same immutable document content.
export function suggestedName(content: DocumentContent) {
  const cached = suggestions.get(content);
  if (cached !== undefined) return cached;

  let opening = '';
  function findTitle(block: DocumentContent): string {
    if (block.type === 'title') return firstLine(block);
    if (
      block.type === 'paragraph' ||
      block.type === 'heading' ||
      block.type === 'code_block' ||
      block.type === 'mdx_block'
    ) {
      opening ||= firstLine(block);
      return '';
    }
    for (const child of block.content ?? []) {
      const title = findTitle(child);
      if (title) return title;
    }
    return '';
  }

  const name = shorten(findTitle(content) || opening);
  suggestions.set(content, name);
  return name;
}

export function documentName(doc: Pick<PageDocument, 'title' | 'content'>) {
  return doc.title.trim() || suggestedName(doc.content) || editor.untitled;
}
