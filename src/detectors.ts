import type {
  BuiltIns,
  Detector,
  DetectorContext,
  Issue,
  IssueType,
  Target,
} from './types.js';
import { usageDetectors } from './usage.js';

// Each target starts a four-grade band of hard sentences.
export const targets: Record<Target, number> = {
  ACCESSIBLE: 8,
  NORMAL: 10,
  TECHNICAL: 14,
};
const hardBandWidth = 4;

export function selectDifficulty(
  enabled: ReadonlySet<IssueType>,
  target: Target
) {
  const firstHard = targets[target];
  const hard = enabled.has('hard') ? 'hard' : undefined;
  const veryHard = enabled.has('veryHard') ? 'veryHard' : undefined;
  return (score: number) => {
    const offset = Math.round(score) - firstHard;
    if (offset < 0) return;
    // A disabled finding leaves its band empty.
    return offset < hardBandWidth ? hard : veryHard;
  };
}

const allChecks = { hard: true, veryHard: true, ...usageDetectors };

function checkName(name: string): asserts name is IssueType {
  if (typeof name !== 'string' || !Object.hasOwn(allChecks, name))
    throw new RangeError('Unknown built-in detector: ' + name);
}

export function selectBuiltIns(settings: BuiltIns = true): Set<IssueType> {
  if (settings === false) return new Set();
  if (Array.isArray(settings)) {
    for (const name of settings) checkName(name);
    return new Set(settings);
  }
  const enabled = new Set(Object.keys(allChecks) as IssueType[]);
  if (settings === true) return enabled;
  if (!settings || typeof settings !== 'object')
    throw new TypeError('Invalid builtIns setting');
  for (const [name, active] of Object.entries(settings)) {
    checkName(name);
    if (typeof active !== 'boolean')
      throw new TypeError('Expected a boolean for ' + name);
    if (!active) enabled.delete(name);
  }
  return enabled;
}

function checkIssue<Kind extends string>(
  text: string,
  { type, start, end }: Issue<Kind>
): Issue<Kind> {
  if (typeof type !== 'string' || !type.trim())
    throw new TypeError('Expected a nonempty issue type');
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    start >= end ||
    end > text.length ||
    (text.codePointAt(start - 1) ?? 0) > 0xffff ||
    (text.codePointAt(end - 1) ?? 0) > 0xffff
  )
    throw new RangeError('Invalid UTF-16 range for ' + type);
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
    if (typeof result !== 'object')
      throw new TypeError('Expected an issue or iterable of issues');
    if (Symbol.iterator in result) {
      for (const finding of result) issues.push(checkIssue(text, finding));
    } else {
      issues.push(checkIssue(text, result));
    }
  }
}
