import { readFileSync } from 'node:fs';

// Read from source in Node tests. The desktop build embeds these strings.
export const editor = readFileSync(
  new URL('../../prompts/editor.md', import.meta.url),
  'utf8'
);
export const fixes = readFileSync(
  new URL('../../prompts/fixes.md', import.meta.url),
  'utf8'
);
export const review = readFileSync(
  new URL('../../prompts/review.md', import.meta.url),
  'utf8'
);
