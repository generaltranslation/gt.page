import { isDeepStrictEqual } from 'node:util';
import type { Label, ReadabilityResult } from '../src/types.ts';
import { expectedIssues, type Example } from './corpus.ts';

type Analyze = (text: string) => ReadabilityResult;
type Split = (text: string) => string[];
type Failure = { check: string; expected: unknown; actual: unknown };

function positions(issues: Label[]) {
  return issues
    .map(({ type, start, end }) => [type, start, end].join('/'))
    .sort();
}

function metrics({
  counts: { letters, words, sentences },
  score,
}: ReadabilityResult) {
  return { letters, words, sentences, score };
}

export function evaluate(row: Example, analyze: Analyze, split: Split) {
  const failures: Failure[] = [];
  const check = (check: string, expected: unknown, actual: unknown) => {
    if (!isDeepStrictEqual(expected, actual))
      failures.push({ check, expected, actual });
  };
  const result = analyze(row.text);
  for (const key of ['letters', 'words', 'sentences'] as const) {
    if (row[key] !== undefined) check(key, row[key], result.counts[key]);
  }
  if (row.segments !== undefined)
    check('segments', row.segments, split(row.text));
  if (row.check) {
    const actual = result.issues
      .map(({ type, range }) => ({
        type: type.slice(type.indexOf('.') + 1) as Label['type'],
        ...range,
      }))
      .filter((issue) => row.check!.includes(issue.type));
    check('issues', positions(expectedIssues(row)), positions(actual));
  }
  if (row.equivalent !== undefined) {
    check('equivalent', metrics(result), metrics(analyze(row.equivalent)));
  }
  if (row.harder !== undefined) {
    const rewrite = analyze(row.harder).score;
    if (!(rewrite > result.score))
      check('harder', '> ' + result.score, rewrite);
  }
  return { id: row.id, group: row.group, failures };
}

export type Outcome = ReturnType<typeof evaluate>;

export function aggregate(results: Outcome[]) {
  const groups = new Map<string, { passed: number; total: number }>();
  let passed = 0;
  for (const row of results) {
    const group = groups.get(row.group) ?? { passed: 0, total: 0 };
    group.total++;
    if (row.failures.length === 0) {
      group.passed++;
      passed++;
    }
    groups.set(row.group, group);
  }
  return { passed, total: results.length, groups: Object.fromEntries(groups) };
}
