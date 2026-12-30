import { enUS } from '@gt-grader/en-us';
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

// Plain English means the one bundled configuration. Other regions, such as
// en-GB, stay unconfigured instead of being graded as US English.
function resolveLocale<O extends { locale?: string }>(options: O): O {
  return /^en$/i.test(options.locale ?? '')
    ? { ...options, locale: enUS.locale }
    : options;
}

/** Grade with the bundled US English configuration by default. */
export class Grader<
  const in out P extends PluginList = never,
> extends BaseGrader<RuleType, P, BuiltInType> {
  constructor(...[options = {}]: GraderArgs<P, BuiltInType, GraderOptions<P>>) {
    super(resolveLocale(options), enUS);
  }
}

const defaultGrader = new Grader();

/** Grade one document with the US English defaults. */
export function grade(text: string, options?: GradeOptions): DefaultResult {
  return defaultGrader.grade(text, options);
}
