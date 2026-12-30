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
  runRules,
  type RuleSentence,
  type RuleDefinition,
} from './rules/run.js';

const definitions = {
  passive,
  hiddenAction,
  weakVerbUse,
  qualifier,
  filler,
  complex,
  negativeOrIndirect,
  intensifier,
  adverb,
};

export type RuleType = keyof typeof definitions;

// Public matchers return qualified codes. The language compiler keeps the
// detectors private and shares one scan across the selected rules.
type Matchers = {
  readonly [K in RuleType]: (
    text: string,
    sentence: RuleSentence
  ) => { type: `english.${K}`; start: number; end: number }[];
};

export const englishRules = Object.freeze(
  Object.fromEntries(
    Object.values(definitions).map(({ type, detect }) => {
      const checks = [{ type: `english.${type}` as const, detect }];
      return [
        type,
        (text: string, sentence: RuleSentence) =>
          runRules(text, sentence, checks),
      ];
    })
  )
) as Matchers;

export function isEnglishRule(name: string, rule: unknown): name is RuleType {
  return (
    Object.hasOwn(englishRules, name) && englishRules[name as RuleType] === rule
  );
}

export const compileRules = (selected: ReadonlyMap<string, unknown>) => {
  const checks: RuleDefinition<RuleType>[] = [];
  for (const [name, check] of selected) {
    if (!isEnglishRule(name, check)) return;
    checks.push(definitions[name]);
  }
  return (text: string, sentence: RuleSentence) =>
    runRules(text, sentence, checks);
};
