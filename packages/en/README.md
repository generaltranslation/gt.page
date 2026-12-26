# @gt-grader/en

Use English text analysis on its own or through [gt-grader](../grader). Each subpath exports synchronous functions and TypeScript declarations. Importing the segmenter alone loads no writing checks or specialist vocabulary.

This is a private workspace package. From the repository root run `pnpm install --frozen-lockfile` and `pnpm --filter @gt-grader/en build`. Both grader builds bundle the English rules.

## Public imports

The package has three main entry points and nine individual rule imports. The root `@gt-grader/en` keeps the original `segment`, `Sentence` and `Word` exports.

| Import                       | What it does                                                                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@gt-grader/en/segmenter`    | `segment(text)` returns sentences with word spans. Use `normalizeWord(token)` for tokens from a different splitter.                                |
| `@gt-grader/en/scoring`      | `englishScoring(text, words)` supplies word and sentence adjustments to the [shared grade formula](../grader/README.md#how-english-scoring-works). |
| `@gt-grader/en/rules`        | `checkRules(text, sentence)` runs all nine checks. `ruleNames` lists their names and `selectRules` prepares a reusable subset.                     |
| `@gt-grader/en/rules/<name>` | Each module exports one function named after its rule. It takes the original document and one sentence.                                            |

## Run one rule

```ts
import { segment } from '@gt-grader/en/segmenter';
import { passive } from '@gt-grader/en/rules/passive';

const text = 'We waited. The report was quickly reviewed.';
const issues = segment(text).flatMap((sentence) => passive(text, sentence));
const { start, end } = issues[0];
text.slice(start, end); // 'was quickly reviewed'
```

The returned issue has `type`, `start` and `end`. Always pass the full original document, including when checking later sentences. A single rule import loads its own helpers and skips the other eight rules.

## How the modules depend on each other

The segmenter produces the data that scoring and rules consume. Both accept presegmented input, so neither loads the segmenter at runtime. Scoring and rules also run independently of each other. Disabling a writing check leaves the reading grade unchanged.

| Module    | Internal dependencies                                                                                                                                                        |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Segmenter | The word tokenizer uses normalization to match punctuation and word forms. Sentence boundaries use tokens and period handling for initials, abbreviations and similar cases. |
| Scoring   | Vowel runs affect word effort. Syntax estimates clause complexity. Terminology uses the subject vocabulary and a verb check from syntax to identify specialist meanings.     |
| Rules     | The combined checker runs the nine individual matchers over the same words and shares phrase matches. The runner maps matches back to document offsets.                      |

No rule imports another rule. Each row below lists the direct import suffixes after `@gt-grader/en/rules/` and the helpers they share.

| Rules                                                  | Shared logic                                                                                              |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `passive`, `hiddenAction`, `weakVerbUse`               | Word lists and verb patterns. These checks skip the phrase matcher.                                       |
| `complex`, `filler`, `qualifier`, `negativeOrIndirect` | The phrase matcher uses shared word lists and chooses the longest matching phrase.                        |
| `adverb`, `intensifier`                                | The same phrase matcher plus degree checks. This keeps “very” in “very cold” from triggering both checks. |

The runner, word tokenizer, normalization routines, vocabulary, terminology, syntax and vowel calculations have no separate public import paths.

## Score a sentence

```ts
import { segment } from '@gt-grader/en/segmenter';
import { englishScoring } from '@gt-grader/en/scoring';

const text = 'The photon was detected because the sensor worked.';
const [{ words }] = segment(text);
const scoring = englishScoring(text, words);
scoring.sentenceCost; // 3 for one clause cue and a specialist term
scoring.wordCost(1, 0.36); // 2.5 for 'photon' after the specialist minimum
```

Pass the words of one sentence at a time. `wordCost(index, lengthCost)` applies the English adjustments to the supplied base cost. The grader handles numeric tokens and URLs separately, calculates the sentence grade and takes the word-weighted document average.

## Sentence and word boundaries

Each sentence has `start`, `end` and `words`. Each word has `start`, `end` and `form`. Ranges are half-open UTF-16 offsets in the original input. Word forms are lowercase, NFC-normalized and use standard apostrophes and hyphens for matching.

A line break always ends the current sentence. Empty lines and lines without words are skipped. Sentence ranges include terminal punctuation and omit surrounding whitespace. Abbreviations, quoted speech and names depend on context, so ambiguous prose can yield unexpected splits.

- Hyphenated compounds and contractions stay together, including adjacent apostrophes and hyphens in `jack-o’-lantern`. Soft hyphens and word joiners remain in the original range and are omitted from the matching form.
- Decimal numbers, fractions such as `½` and `3/4`, mixed numbers written without a space, and signed scientific exponents count as single tokens. An en dash separates range endpoints.
- A superscript immediately following sentence punctuation is treated as a note marker. A closing parenthesis outside a URL stays outside the word span.

Run `pnpm --filter @gt-grader/en test` for the package tests. From the workspace root, `pnpm test` also checks integration with the grader, `pnpm eval` runs the public development corpus and `pnpm check:package` tests each packed library in isolation.
