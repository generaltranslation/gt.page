import type { Node } from 'prosemirror-model';
import type { Target } from 'gt-grader';

// Only display metadata crosses into the editor. The host retains the code.
export type RuleInfo = {
  id: string;
  name: string;
  description: string;
  color: string;
};
export type Settings = {
  target: Target;
  disabled: string[];
  rules?: RuleInfo[];
};
export type RuleMatch = { type: string; start: number; end: number };
export type RuleRunner = (text: string) => Promise<{
  issues: RuleMatch[];
  ruleErrors: string[];
}>;
export type Finding = {
  type: string;
  from: number;
  to: number;
  text: string;
};
export type Report = {
  score: number;
  words: number;
  letters: number;
  sentences: number;
  issues: Finding[];
  ruleErrors?: string[];
};

export type Snapshot = {
  text: string;
  runs: { start: number; pos: number }[];
};
export type Request = { snapshot: Snapshot; settings: Settings };

// Both detectors report UTF-16 ranges in projected text. A sorted list lets
// us map overlapping and repeated findings with one pass through the runs.
export function mapFindings(
  { text, runs }: Snapshot,
  issues: readonly RuleMatch[]
): Finding[] {
  let cursor = 0;
  return issues.map(({ start, end, type }) => {
    while (cursor + 1 < runs.length && runs[cursor + 1]!.start <= start)
      cursor++;
    const run = runs[cursor]!;
    const from = run.pos + start - run.start;
    return { type, from, to: from + end - start, text: text.slice(start, end) };
  });
}

// Read only current writing preferences from storage or a saved editor.
export function readSettings(value: unknown): Settings | undefined {
  if (
    !value ||
    typeof value !== 'object' ||
    !('target' in value) ||
    !('disabled' in value)
  )
    return;
  const { target, disabled } = value;
  if (
    (target !== 'NORMAL' &&
      target !== 'ACCESSIBLE' &&
      target !== 'TECHNICAL') ||
    !Array.isArray(disabled) ||
    !disabled.every((id) => typeof id === 'string')
  )
    return;
  return { target, disabled: disabled.filter((id) => id !== 'custom') };
}

// Formatting can split a word into several text nodes without using any
// document positions. A gap, on the other hand, means a block or inline atom.
// Give each uninterrupted run one offset pair, both in UTF-16 units.
export function project(doc: Node): Snapshot {
  const runs: Snapshot['runs'] = [];
  let text = '';
  let end = -1;
  doc.descendants((node, pos) => {
    if (!node.isText) return;
    if (pos !== end) {
      if (text.length) text += '\n';
      runs.push({ start: text.length, pos });
    }
    text += node.text;
    end = pos + node.nodeSize;
  });
  return { text, runs };
}
