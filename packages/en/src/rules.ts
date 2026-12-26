import type { Sentence } from './segmenter.js';
import { adverb } from './rules/adverb.js';
import { complex } from './rules/complex.js';
import { filler } from './rules/filler.js';
import { hiddenAction } from './rules/hiddenAction.js';
import { intensifier } from './rules/intensifier.js';
import { negativeOrIndirect } from './rules/negativeOrIndirect.js';
import { passive } from './rules/passive.js';
import { qualifier } from './rules/qualifier.js';
import { weakVerbUse } from './rules/weakVerbUse.js';
import {
  appendRuleIssues,
  ruleDefinition,
  runRules,
  type RuleIssue,
} from './rules/run.js';

export type { RuleIssue } from './rules/run.js';

const definitions = [
  passive,
  hiddenAction,
  weakVerbUse,
  qualifier,
  filler,
  complex,
  negativeOrIndirect,
  intensifier,
  adverb,
].map((rule) => rule[ruleDefinition]);

export const ruleNames = Object.freeze(definitions.map(({ type }) => type));
export type RuleType = (typeof ruleNames)[number];

/** Prepare a reusable check that appends to a document's issue list. */
export function selectRules(enabled?: ReadonlySet<string>) {
  const checks = enabled
    ? definitions.filter(({ type }) => enabled.has(type))
    : definitions;
  if (!checks.length) return undefined;
  return (
    text: string,
    sentence: Sentence,
    issues: Pick<RuleIssue<RuleType>[], 'push'>
  ) => appendRuleIssues(text, sentence, checks, issues);
}

/** Check all rules in one pass and return findings in document order. */
export function checkRules(text: string, sentence: Sentence) {
  return runRules(text, sentence, definitions);
}
