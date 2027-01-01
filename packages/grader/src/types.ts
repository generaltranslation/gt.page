import type { enUS } from '@gt-grader/en-us';
import type {
  CoreOptions,
  CoreResult,
  TextRange,
  Difficulty,
  PluginList,
} from '../../core/src/contract.js';

export type RuleType =
  | keyof typeof enUS.rules
  | keyof typeof enUS.optionalRules;

export type IssueType = Difficulty | RuleType;
export type Label = { type: IssueType; start: number; end: number };
/** Issues from the default checks. Optional checks add their own types. */
export type BuiltInType =
  | `difficulty.${Difficulty}`
  | `english.${keyof typeof enUS.rules}`;
export type GraderOptions<P extends PluginList = PluginList> = Omit<
  CoreOptions<RuleType, P, BuiltInType>,
  'languages'
>;

export type ReadabilityResult = CoreResult<{
  type: BuiltInType;
  range: TextRange;
}>;
