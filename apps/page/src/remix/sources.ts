import type { Sources } from './edits.ts';
// oxlint-disable-next-line import/default -- Vite exports the source text for ?raw imports.
import grader from 'gt-grader/grade.ts?raw';
const files = import.meta.glob<string>(
  ['../editor/*.{ts,tsx,css}', '../grading/*.ts'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  }
);
// The sandbox edits its own copy of the standalone TypeScript scorer.
export const original: Sources = {
  'gt-grader.ts': grader,
  ...Object.fromEntries(
    Object.entries(files).map(([name, body]) => [
      name.replace(/^\.\.\/(editor\/)?/, ''),
      body,
    ])
  ),
};
