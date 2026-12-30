import { en } from '@gt-grader/en';
import { labels } from './messages/en-US.js';

// Libraries that extend enUS need these names to emit their declarations.
export type { Sentence, Word } from '@gt-grader/en/segmenter';

/** US English extends the shared English configuration. */
export const enUS = Object.freeze({ ...en, locale: 'en-US' });

/** US English labels keyed by fully qualified built-in issue types. */
export const issueLabels: Readonly<typeof labels> & {
  // Core graders can also report codes from other languages and custom plugins.
  readonly [type: `${string}.${string}`]: string | undefined;
} = Object.freeze(labels);
