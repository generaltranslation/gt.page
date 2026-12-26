import assert from 'node:assert/strict';
import { copyFileSync } from 'node:fs';
import { Grader, grade } from 'gt-grader';

// Copy the standalone file just as an editor embedding the source would.
copyFileSync(new URL(import.meta.resolve('gt-grader/grade.ts')), 'grade.ts');
const { grade: standalone } = await import('./grade.ts');
const text = 'The report was quickly reviewed.';
const result = grade(text);
assert.equal(result.words, 5);
assert.ok(result.issues.some((issue) => issue.type === 'passive'));
assert.deepEqual(new Grader().grade(text), result);
assert.deepEqual(standalone(text), result);
