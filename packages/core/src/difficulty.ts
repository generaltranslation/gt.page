import type { Difficulty, SyncPlugin } from './contract.js';
import { errorMessage } from './errors.js';

export interface DifficultyOptions {
  readonly hard?: number;
  readonly veryHard?: number;
  readonly minWords?: number;
}

export const defaultDifficulty = Object.freeze({
  hard: 10,
  veryHard: 14,
  minWords: 12,
});

type DifficultyPlugin = SyncPlugin<
  Record<Difficulty, null>,
  'sentence',
  'difficulty'
>;

export function classifyDifficulty(
  score: number,
  words: number,
  { hard, veryHard, minWords }: Required<DifficultyOptions>
): Difficulty | undefined {
  const rounded = Math.round(score);
  if (words < minWords || rounded < hard) return;
  return rounded >= veryHard ? 'veryHard' : 'hard';
}

/** Classify each sentence at most once using its rounded score. */
export function sentenceDifficulty({
  hard = defaultDifficulty.hard,
  veryHard = defaultDifficulty.veryHard,
  minWords = defaultDifficulty.minWords,
}: DifficultyOptions = {}): DifficultyPlugin {
  if (
    !Number.isInteger(hard) ||
    !Number.isInteger(veryHard) ||
    hard < 1 ||
    hard >= veryHard ||
    veryHard > 18
  )
    throw new RangeError(errorMessage('invalidThresholds'));
  if (!Number.isSafeInteger(minWords) || minWords < 1)
    throw new RangeError(errorMessage('invalidMinWords'));
  const options = { hard, veryHard, minWords };
  return Object.freeze<DifficultyPlugin>({
    name: 'difficulty',
    scope: 'sentence',
    mode: 'sync',
    run({ sentence, range }) {
      const type = classifyDifficulty(
        sentence.score,
        sentence.words.length,
        options
      );
      return type ? [{ type, range }] : [];
    },
  });
}
