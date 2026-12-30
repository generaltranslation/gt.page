import type { Sources } from './edits.ts';

const files = import.meta.glob<string>(
  ['../editor/*.{ts,tsx,css}', '../grading/*.ts'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  }
);
export const original: Sources = Object.fromEntries(
  Object.entries(files).map(([name, body]) => [
    name.replace(/^\.\.\/(editor\/)?/, ''),
    body,
  ])
);
