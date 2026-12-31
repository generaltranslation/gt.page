import { locale } from '../editor/locale.ts';
import { documentName } from './documentName.ts';
import { plaintext } from './documents.ts';
import type { PageDocument, StoredDocument } from './storage';

const previewLength = 120;
let sentences: Intl.Segmenter | undefined;

// Restoring a version applies only its title and content. Other metadata can
// change without making a new version worth keeping.
export function sameDraft(a: StoredDocument, b: StoredDocument) {
  return (
    (a.title ?? '') === (b.title ?? '') &&
    JSON.stringify(a.content) === JSON.stringify(b.content)
  );
}

function textBlocks(doc: PageDocument) {
  return plaintext(doc)
    .split('\n\n')
    .map((block) => block.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

// Start at the sentence where the text stops matching the current draft. When
// the draft only added text, that is the last sentence of the version.
function fromDifference(text: string, current = '') {
  let shared = 0;
  while (shared < text.length && text[shared] === current[shared]) shared++;
  sentences ??= new Intl.Segmenter(locale, { granularity: 'sentence' });
  const at = Math.min(shared, text.length - 1);
  const start = sentences.segment(text).containing(at)?.index ?? 0;
  return start ? `…${text.slice(start)}` : text;
}

// Show what tells versions apart. Leave out a name the current draft shares,
// an opening title that only repeats the name, and text that hasn't changed.
export function versionPreview(version: PageDocument, current: PageDocument) {
  const name = documentName(version);
  const renamed = name !== documentName(current);
  const blocks = textBlocks(version);
  const currentBlocks = textBlocks(current);
  const first = blocks[0] === name ? 1 : 0;

  let changed = first;
  while (changed < blocks.length && blocks[changed] === currentBlocks[changed])
    changed++;
  let body = blocks.slice(first);
  if (changed < blocks.length || blocks.length < currentBlocks.length) {
    const start = Math.max(first, Math.min(changed, blocks.length - 1));
    const [opening, ...rest] = blocks.slice(start);
    body = opening
      ? [fromDifference(opening, currentBlocks[start]), ...rest]
      : [];
  }
  const preview = body.join(' ').slice(0, previewLength);
  return [renamed && name, preview].filter(Boolean).join(' · ') || name;
}
