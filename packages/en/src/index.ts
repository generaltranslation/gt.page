import { labels } from './messages/en-US.js';

export { enUS } from './locales/en-US.js';

/** US English labels keyed by fully qualified built-in issue types. */
export const issueLabels: Readonly<typeof labels> & {
  // Core graders can also report codes from other languages and custom plugins.
  readonly [type: `${string}.${string}`]: string | undefined;
} = Object.freeze(labels);
