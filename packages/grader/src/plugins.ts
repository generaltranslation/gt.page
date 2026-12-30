// Bundle only the matchers here, keeping segmentation and scoring out.
import { englishRules } from '../../en/src/rules.js';
import { sentenceDifficulty, type PluginContext } from '@gt-grader/core';
import type { RuleType } from './types.js';

export {
  defaultDifficulty,
  sentenceDifficulty,
  definePlugin,
  passages,
} from '@gt-grader/core';
export type {
  DifficultyOptions,
  Issue,
  Plugin,
  PluginContext,
} from '@gt-grader/core';

function englishPlugin<Kind extends RuleType>(name: Kind) {
  const rule = englishRules[name];
  return () =>
    Object.freeze({
      name,
      mode: 'sync' as const,
      scope: 'sentence' as const,
      namespace: 'english' as const,
      run({ text, sentence }: PluginContext<'sentence'>) {
        return rule(text, sentence).map(({ start, end }) => ({
          type: name,
          range: { start, end },
        }));
      },
    });
}

const passivePlugin = englishPlugin('passive');
const hiddenActionPlugin = englishPlugin('hiddenAction');
const weakVerbUsePlugin = englishPlugin('weakVerbUse');
const qualifierPlugin = englishPlugin('qualifier');
const fillerPlugin = englishPlugin('filler');
const complexPlugin = englishPlugin('complex');
const negativeOrIndirectPlugin = englishPlugin('negativeOrIndirect');
const intensifierPlugin = englishPlugin('intensifier');
const adverbPlugin = englishPlugin('adverb');

export {
  passivePlugin as passive,
  hiddenActionPlugin as hiddenAction,
  weakVerbUsePlugin as weakVerbUse,
  qualifierPlugin as qualifier,
  fillerPlugin as filler,
  complexPlugin as complex,
  negativeOrIndirectPlugin as negativeOrIndirect,
  intensifierPlugin as intensifier,
  adverbPlugin as adverb,
};

/** The US English checks in default order, ready to extend or filter. */
export const defaultPlugins = Object.freeze([
  sentenceDifficulty(),
  passivePlugin(),
  hiddenActionPlugin(),
  weakVerbUsePlugin(),
  qualifierPlugin(),
  fillerPlugin(),
  complexPlugin(),
  negativeOrIndirectPlugin(),
  intensifierPlugin(),
  adverbPlugin(),
]);
