import type { Node } from 'prosemirror-model';
import type {
  GradeOptions,
  GradingSession,
  ReadabilityResult,
  SessionSnapshot,
} from 'gt-grader';
import type { DifficultyOptions } from 'gt-grader/plugins';
import type { IssueType } from './checks.ts';
import { projectWith } from './projection.ts';
import { valueRanges } from './values.ts';
import { readYaml } from './yaml.ts';

// Only display metadata crosses into the editor. The host retains the code.
export type RuleInfo = {
  id: IssueType;
  name: string;
  description: string;
  color: string;
};
export type Settings = {
  target: Required<Pick<DifficultyOptions, 'hard' | 'veryHard'>>;
  disabled: IssueType[];
  rules?: RuleInfo[];
};
export type RuleMatch = { type: IssueType; start: number; end: number };
export type RuleRunner = (text: string) => Promise<{
  issues: RuleMatch[];
  ruleErrors: IssueType[];
}>;
export type Finding = {
  type: IssueType;
  from: number;
  to: number;
  text: string;
};
export type Report = Omit<ReadabilityResult, 'issues'> & {
  issues: Finding[];
  ruleErrors?: IssueType[];
};

export type Snapshot = {
  text: string;
  /** Inline code and MDX expressions. The grader reads each as one word. */
  opaque: GradeOptions['opaque'];
  runs: { start: number; pos: number }[];
};
export type Request = { snapshot: Snapshot; settings: Settings };

// A worker owns one session. Keep document positions on the editor side and
// send only the projected text or a replacement within its previous version.
// A request without settings keeps the session and its cached results.
export type GradeRequest = { id: number } & (
  | { settings: Settings; text: string; opaque: Snapshot['opaque'] }
  | { text: string; opaque: Snapshot['opaque'] }
  | { edit: Parameters<GradingSession['apply']>[0] }
);
export type GradeResponse = { id: number; result: SessionSnapshot['result'] };

// Synchronous fallback for browsers without module workers.
export function project(doc: Node): Snapshot {
  return projectWith(doc, (block) => valueRanges(block, readYaml));
}
