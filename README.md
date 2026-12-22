# @generaltranslation/prose

`readability(text, options?)` is a synchronous, deterministic TypeScript function for US English. It runs locally with no runtime dependencies, model weights or network calls. It estimates reading difficulty and returns offsets for editorial suggestions.

Use the pinned Node.js and pnpm versions, then run `pnpm install --frozen-lockfile` and `pnpm build`. The package entry point is the minified ES module `dist/index.js` with types in `dist/index.d.ts`.

To use the standalone function, copy `dist/readability.ts` into your project and import from `'./readability'`.

```ts
import { readability } from '@generaltranslation/prose';

const text = 'The report was quickly reviewed by the committee.';
const result = readability(text);
// {
//   score: 6, letters: 41, words: 8, sentences: 1,
//   issues: [
//     { type: 'passive', start: 11, end: 31 },
//     { type: 'adverb', start: 15, end: 22 }
//   ]
// }

const { start, end } = result.issues[0];
text.slice(start, end); // 'was quickly reviewed'
```

## Contract

- `score` is a whole-number estimate on a 1–18 scale. Zero means there are no words. A higher score means harder prose. The weights are hand-set and have not been calibrated against US school grades or reader comprehension.
- `letters` counts Unicode letter code points after NFC normalization. `words` counts tokens, including numbers. Contractions, hyphenated compounds, decimals, email addresses and recognized URLs count as single tokens. Emoji and punctuation alone contribute no words.
- `sentences` counts segments with at least one word. Each line starts fresh, including CRLF and Unicode line separators. Within a line, [the splitter](src/segment.ts) uses surrounding words and punctuation to handle initials, abbreviations, lists, quotes and dialogue attribution. It normalizes tokens for matching while keeping offsets in the original string.
- `issues` contains only `{ type, start, end }`. Ranges are sorted by start, then longest first. They can overlap. Offsets are inclusive at the start and exclusive at the end, in UTF-16 units just like `String.prototype.slice`.

Only `locale: 'en-US'` is supported and it is the default. The caller supplies US English prose. There is no language detection. Unknown locales or targets throw `RangeError`.

```ts
readability(text, { locale: 'en-US', target: 'ACCESSIBLE' });
```

The optional `target` controls sentence-level findings. It leaves the score, counts and usage checks unchanged. A difficult sentence gets one finding covering its trimmed range, including terminal punctuation.

| Target             | `hard` | `veryHard` |
| ------------------ | -----: | ---------: |
| `ACCESSIBLE`       |   8–11 |        12+ |
| `NORMAL` (default) |  10–13 |        14+ |
| `TECHNICAL`        |  14–17 |         18 |

[Usage rules](src/usage.ts) identify `passive`, `adverb`, `intensifier`, `qualifier`, `filler`, `complex`, `weakVerbUse`, `hiddenAction` and `negativeOrIndirect`. They use local phrase and verb context. For example, “has written” and “has been written” differ, as do “a weekly report” and “it arrives weekly.” Editorial suggestions can be wrong, especially for participles that double as adjectives.

## How scoring works

[The formula](src/grade.ts) combines word complexity, subject knowledge, sentence length and signs of embedded clauses. The issue count has no direct effect on the grade.

1. For each word, count letters and runs of vowels including `y` after removing accents. Apply a silent-ending adjustment for common final `e` and `ed` patterns. A word contributes `0.18` per letter beyond four (up to seven extra letters) and `0.52` per adjusted vowel run beyond one (up to four extra runs). Numeric tokens contribute `0.25`. Email addresses and common web prefixes have a fixed cost of `1`.
2. [Check for specialist usage](src/terminology.ts). A technical term has a minimum word cost of `2.5`. If any term qualifies, set `prerequisite` to two for that sentence. Otherwise it is zero.
3. Compute the mean and root mean square (RMS) of those costs, including two extra costs of `0.3` to stabilize short samples. RMS gives extra weight to difficult words surrounded by easy ones.
4. Count up to four clause cues. These include subordinators, a new subject after “that,” selected punctuation and comma-plus-conjunction pairs. A nested subject with its own verb can add two cues even when the relative pronoun is missing, as in “the map the guide drew showed the path.” Ignore cues too close to either end and suppress adjacent repeats.

```text
n = number of real words in the sentence
load = max(0, n - 3)
length = 0.31 × min(load, 24) + 0.15 × max(0, load - 24)
grade = min(18, 1 + 4 × mean + 1.5 × RMS + length + clauseCues + prerequisite)
score = round(sum(n × grade) / totalWords)
```

Use the unrounded sentence grade in the document average. Round each sentence grade separately for the target thresholds. Short specialist expressions can still score as easy even when the reader needs domain knowledge.

### When a word needs specialist knowledge

[The vocabulary](src/fields.ts) groups terms by subject. Two agents drafted and reviewed the vocabulary independently of the examples and scores. Integration added shared visual media cues, restored terms with multiple readings and refined which words supply context. Topic cues supply context and carry no penalty on their own. A term that has an ordinary reading needs a distinct clue from the same field within six tokens of the same sentence. Two ambiguous words can support each other when adjacent or joined by a conjunction. Repeating a word gives no extra evidence. Unambiguous terms and certain scientific word parts can stand alone.

This estimates how much background knowledge a general reader might need. A familiar word can have an unfamiliar sense and nearby topic words can be coincidental. The vocabulary has finite coverage. It does not measure a specific reader’s familiarity with a topic.

## Development

Run `pnpm lint` for Oxlint and Oxfmt, `pnpm typecheck` for the full project, `pnpm test` for contract and parity tests, `pnpm size` for minified and gzip bytes, and `pnpm eval` to measure the [development corpus](evals/README.md). Build artifacts and reports stay local. See [the agent workflow](AGENTS.md) for separate implementation, challenge-author and independent evaluation rounds.
