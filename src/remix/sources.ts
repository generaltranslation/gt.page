import type { Sources } from './edits.ts';
// oxlint-disable-next-line import/default -- Vite exports the source text for ?raw imports.
import grader from '../../node_modules/gt-grader/dist/grade.ts?raw';
const files = import.meta.glob<string>(
  ['../editor/*.{ts,tsx,css}', '../grading/*.ts'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  }
);
// The linked package builds a self-contained TypeScript version of the scorer.
// Customizing this module never changes the sibling checkout.
export const original: Sources = {
  'gt-grader.ts': grader,
  ...Object.fromEntries(
    Object.entries(files).map(([name, body]) => [
      name.replace(/^\.\.\/(editor\/)?/, ''),
      body,
    ])
  ),
};
