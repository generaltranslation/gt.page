import { ruleNames } from '@gt-grader/en/rules';
import { errors } from './messages/en-US.js';
import { validRange } from './range.js';
import type {
  BuiltIns,
  Detector,
  DetectorContext,
  Issue,
  IssueType,
  Target,
} from './types.js';

// Each target starts a four-grade band of hard sentences.
export const targets: Record<Target, number> = {
  ACCESSIBLE: 8,
  NORMAL: 10,
  TECHNICAL: 14,
};
const hardBandWidth = 4;
const minWordsForDifficulty = 12;

export function selectDifficulty(
  enabled: ReadonlySet<IssueType>,
  target: Target
) {
  const firstHard = targets[target];
  const hard = enabled.has('hard') ? 'hard' : undefined;
  const veryHard = enabled.has('veryHard') ? 'veryHard' : undefined;
  return (score: number, wordCount: number) => {
    if (wordCount < minWordsForDifficulty) return;
    const offset = Math.round(score) - firstHard;
    if (offset < 0) return;
    // A disabled finding leaves its band empty.
    return offset < hardBandWidth ? hard : veryHard;
  };
}

export const defaultChecks: ReadonlySet<IssueType> = new Set<IssueType>([
  'hard',
  'veryHard',
  ...ruleNames,
]);

// A replacement callback keeps names containing '$&' or '$`' literal.
function withName(message: string, name: string): string {
  return message.replace('{name}', () => name);
}

function checkName(name: string): asserts name is IssueType {
  if (!defaultChecks.has(name as IssueType))
    throw new RangeError(withName(errors.unknownBuiltIn, name));
}

export function selectBuiltIns(
  settings: BuiltIns = true
): ReadonlySet<IssueType> {
  if (settings === true) return defaultChecks;
  if (settings === false) return new Set();
  if (Array.isArray(settings)) {
    for (const name of settings) checkName(name);
    return new Set(settings);
  }
  if (!settings || typeof settings !== 'object')
    throw new TypeError(errors.invalidBuiltIns);
  const enabled = new Set(defaultChecks);
  for (const [name, active] of Object.entries(settings)) {
    checkName(name);
    if (typeof active !== 'boolean')
      throw new TypeError(withName(errors.invalidFlag, name));
    if (!active) enabled.delete(name);
  }
  return enabled;
}

function checkIssue<Kind extends string>(
  text: string,
  { type, start, end }: Issue<Kind>
): Issue<Kind> {
  if (typeof type !== 'string' || !type.trim())
    throw new TypeError(errors.invalidIssueType);
  if (!validRange(text, start, end))
    throw new RangeError(withName(errors.invalidRange, type));
  return { type, start, end };
}

export function runDetectors<Kind extends string>(
  detectors: readonly Detector<Kind>[],
  text: string,
  context: DetectorContext,
  issues: Issue<Kind>[]
) {
  Object.freeze(context);
  for (const detect of detectors) {
    const result = detect(text, context);
    if (result == null) continue;
    if (typeof result !== 'object') throw new TypeError(errors.invalidResult);
    if (Symbol.iterator in result) {
      for (const finding of result) issues.push(checkIssue(text, finding));
    } else {
      issues.push(checkIssue(text, result));
    }
  }
}
