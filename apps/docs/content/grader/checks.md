# Configuring checks

Choose which writing suggestions to show and reuse those settings across drafts.

## Select checks

By default, gt-grader runs every check available for the input language. Pass an array to `builtIns` to select specific checks.

```ts
import { Grader } from 'gt-grader';

const grader = new Grader({ builtIns: ['passive'] });
const result = grader.grade('The plans were quickly approved.');

console.log(result.issues);
// [{ type: 'passive', start: 10, end: 31 }]
```

The grader flags “were quickly approved” and skips the separate adverb suggestion for “quickly”. To keep all checks except adverbs, use `builtIns: { adverb: false }`.

## Choose a reading target

The `hard` and `veryHard` checks apply only to sentences of at least 12 words. The grader still scores shorter sentences and runs all other enabled checks on them. The reading target sets the score thresholds for each warning.

| Target               | Hard  | Very hard |
| -------------------- | ----- | --------- |
| `'ACCESSIBLE'`       | 8–11  | 12–18     |
| `'NORMAL'` (default) | 10–13 | 14–18     |
| `'TECHNICAL'`        | 14–17 | 18        |

For example, a 12-word sentence scoring 8 gets a `hard` warning with `target: 'ACCESSIBLE'`. Changing the target or selected checks leaves the document score unchanged.
