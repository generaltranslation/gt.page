import type { Sentence, Word } from '../segmenter.js';

export interface RulePhrase {
  readonly type: 'filler' | 'complex' | 'negativeOrIndirect' | 'qualifier';
  readonly forms: readonly string[];
  readonly introductory: boolean;
}

/** The forms in one uninterrupted run, alongside the original sentence offsets. */
interface RuleRun {
  text: string;
  words: Word[];
  first: number;
  forms: string[];
  phrases?: (RulePhrase | undefined)[];
}

/** Report inclusive word indices in this run, optionally starting inside a token. */
type RuleDetector = (
  run: RuleRun,
  report: (first: number, last: number, startOffset?: number) => void
) => void;

export interface RuleIssue<Kind extends string = string> {
  type: Kind;
  start: number;
  end: number;
}

interface RuleDefinition<Kind extends string> {
  type: Kind;
  detect: RuleDetector;
}

// The rules entry point combines the underlying matchers so that all rules
// see one shared token run. A direct import only needs its own matcher.
export const ruleDefinition = Symbol();
export interface EnglishRule<Kind extends string> {
  (text: string, sentence: Sentence): RuleIssue<Kind>[];
  readonly [ruleDefinition]: RuleDefinition<Kind>;
}

export function defineRule<Kind extends string>(
  type: Kind,
  detect: RuleDetector
): EnglishRule<Kind> {
  const definition = Object.freeze({ type, detect });
  const checks = [definition];
  const check = (text: string, sentence: Sentence) =>
    runRules(text, sentence, checks);
  return Object.freeze(Object.assign(check, { [ruleDefinition]: definition }));
}

export function appendRuleIssues<Kind extends string>(
  text: string,
  { words }: Sentence,
  checks: readonly RuleDefinition<Kind>[],
  issues: Pick<RuleIssue<Kind>[], 'push'>
) {
  // Punctuation can end a phrase but cannot join two unrelated words.
  for (let i = 0; i < words.length; ) {
    const first = i;
    const forms = [words[i++].form];
    while (i < words.length) {
      const gap = text.slice(words[i - 1].end, words[i].start);
      if (gap !== ' ' && /\S/.test(gap)) break;
      forms.push(words[i++].form);
    }
    const run: RuleRun = { text, words, first, forms };
    for (const { type, detect } of checks) {
      detect(run, (start, end, offset) => {
        issues.push({
          type,
          start: offset ?? words[first + start].start,
          end: words[first + end].end,
        });
      });
    }
  }
}

export function runRules<Kind extends string>(
  text: string,
  sentence: Sentence,
  checks: readonly RuleDefinition<Kind>[]
): RuleIssue<Kind>[] {
  const issues: RuleIssue<Kind>[] = [];
  appendRuleIssues(text, sentence, checks, issues);
  return issues.sort((a, b) => a.start - b.start || b.end - a.end);
}
