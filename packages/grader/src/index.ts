import { enUS } from '@gt-grader/en';
// Both builds share the engine without exposing its constructor to consumers.
import { BaseGrader } from '../../core/src/engine.js';
import type {
  GradeOptions,
  GraderArgs,
  PluginList,
} from '../../core/src/contract.js';
import type {
  GraderOptions,
  BuiltInType,
  RuleType,
  ReadabilityResult as DefaultResult,
} from './types.js';

export type { GraderOptions } from './types.js';
export type {
  CoreResult as ReadabilityResult,
  GradeOptions,
  GradingSession,
  SessionSnapshot,
} from '../../core/src/contract.js';

/** Grade with the bundled US English configuration by default. */
export class Grader<
  const in out P extends PluginList = never,
> extends BaseGrader<RuleType, P, BuiltInType> {
  constructor(...[options = {}]: GraderArgs<P, BuiltInType, GraderOptions<P>>) {
    super(options, enUS);
  }
}

const defaultGrader = new Grader();

/** Grade one document with the US English defaults. */
export function grade(text: string, options?: GradeOptions): DefaultResult {
  return defaultGrader.grade(text, options);
}
