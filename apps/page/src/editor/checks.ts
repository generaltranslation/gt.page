import { checkTypes } from '../grading/checks.ts';
import type { RuleInfo } from '../grading/document.ts';
import type { CSSProperties } from 'react';
import { checkMessages } from './messages.en-US.ts';

export type WritingCheck = Omit<RuleInfo, 'color'> & { color?: string };

// Keep the identifiers persisted by the grader independent of their labels.
export const builtInChecks: WritingCheck[] = checkTypes.map((id) => {
  const [name, description] = checkMessages[id];
  return { id, name, description };
});

export function writingChecks(rules?: RuleInfo[], external?: RuleInfo) {
  const checks = rules?.length ? [...rules, ...builtInChecks] : builtInChecks;
  return external ? [external, ...checks] : checks;
}

export function markStyle(color?: string) {
  return color ? ({ '--mark': color } as CSSProperties) : undefined;
}
