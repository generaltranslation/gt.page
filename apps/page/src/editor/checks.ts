import { checkTypes } from '../grading/checks.ts';
import type { RuleInfo } from '../grading/document.ts';
import type { Target } from 'gt-grader';
import type { CSSProperties } from 'react';
import { checkMessages, writing } from './messages.en-US.ts';

export type WritingCheck = Omit<RuleInfo, 'color'> & { color?: string };

// Keep the identifiers persisted by the grader independent of their labels.
export const builtInChecks: WritingCheck[] = checkTypes.map((id) => {
  const [name, description] = checkMessages[id];
  return { id, name, description };
});

export function writingChecks(rules?: RuleInfo[]) {
  return rules?.length ? [...rules, ...builtInChecks] : builtInChecks;
}

export function markStyle(color?: string) {
  return color ? ({ '--mark': color } as CSSProperties) : undefined;
}

export const readingTargets = [
  { value: 'ACCESSIBLE', label: writing.accessible },
  { value: 'NORMAL', label: writing.general },
  { value: 'TECHNICAL', label: writing.technical },
] as const satisfies readonly { value: Target; label: string }[];
