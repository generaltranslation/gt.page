# gt-grader

`Grader` estimates reading difficulty and finds writing issues. The default grader uses US English and all 11 built-in checks. It runs synchronously and locally with no runtime dependencies or network calls.

Install a published release with `npm install gt-grader`. The package exports a minified ES module and TypeScript declarations.

For the standalone TypeScript module, copy the file exported as `gt-grader/grade.ts` into your project and import from `'./grade'`.

```ts
import { Grader, issueLabels } from 'gt-grader';

const grader = new Grader();
const text = 'The report was quickly reviewed by the committee.';
const result = grader.grade(text);
// {
//   score: 6, letters: 41, words: 8, sentences: 1,
//   issues: [
//     { type: 'passive', start: 11, end: 31 },
//     { type: 'adverb', start: 15, end: 22 }
//   ]
// }

const { type, start, end } = result.issues[0];
issueLabels[type]; // 'Passive voice'
text.slice(start, end); // 'was quickly reviewed'
```

Reuse a grader across documents, or import `grade` from `'gt-grader'` for a single call. `grade(text, options)` accepts the same options as `new Grader(options).grade(text)`.

## Choosing a segmenter

English uses [`@gt-grader/en/segmenter`](../en/src/segmenter.ts) by default. Other languages use `Intl.Segmenter`. Both builds bundle the English rules. Set `segmenter: 'intl'` to use native sentence and word boundaries for English too. The grader creates both native segmenters once per instance.

```ts
import { Grader, grade } from 'gt-grader';

const native = new Grader({ segmenter: 'intl' });
native.grade('The co-op opened.').words; // 4
grade('The co-op opened.').words; // 3 with the English default
```

To supply another algorithm, pass a synchronous function. This example treats each line of a transcript as one sentence and counts runs of letters and numbers as words.

```ts
import { grade, type Segmenter } from 'gt-grader';

const transcript: Segmenter = function* (text) {
  for (const line of text.matchAll(/\S[^\r\n]*/gu)) {
    const start = line.index;
    const end = start + line[0].trimEnd().length;
    const words = Array.from(
      line[0].matchAll(/[\p{L}\p{M}\p{N}]+/gu),
      (match) => {
        const from = start + match.index;
        return { start: from, end: from + match[0].length };
      }
    );
    yield { start, end, words };
  }
};

grade('Wait. Stay.\nGo!', { segmenter: transcript }).sentences; // 2
```

The function receives the original text and canonical locale once per document, including empty input. Return an array or other synchronous iterable of `SentenceSpan` objects. Each sentence supplies an iterable of `WordSpan` objects. The `segment` function from `@gt-grader/en/segmenter` also works directly as a callback.

- Use nonempty, ordered, nonoverlapping ranges at each level. Both sentence and word offsets are absolute UTF-16 indices into the document, with an exclusive end. Words must fit inside their sentence. Invalid ranges and split surrogate pairs throw.
- The callback controls line breaks and sentence trimming. The grader skips sentences without words. It derives each word's lowercase, NFC-normalized form from its range unless you supply a nonblank `form` for scoring and matching.
- Changing boundaries can change counts, scores and issue ranges. The locale still controls vocabulary and writing checks. The letter count always covers the original document.

## Choosing detectors

`builtIns` controls the built-in checks. Custom functions in `detectors` always run in addition to the selected checks.

| `builtIns`                         | Checks that run                     |
| ---------------------------------- | ----------------------------------- |
| Omitted or `true`                  | All checks available for the locale |
| `{ adverb: false, filler: false }` | All except adverbs and fillers      |
| `['passive', 'hard', 'veryHard']`  | Only those three                    |
| `false` or `[]`                    | No built-ins                        |

Selecting a subset leaves the score and counts unchanged. A disabled check cannot cause another check to take its place. For example, disabling `veryHard` leaves very hard sentences unmarked by `hard`.

### Adding a detector

A detector receives the original string and a read-only context with `locale`, `target`, `score`, `letters`, `words` and `sentences`. This example adds a check for one cliché and disables the built-in adverb check.

```ts
import { Grader, type Detector } from 'gt-grader';

const cliche: Detector<'cliche'> = function* (text) {
  for (const match of text.matchAll(/\blow-hanging fruit\b/giu)) {
    const start = match.index;
    yield { type: 'cliche', start, end: start + match[0].length };
  }
};

const grader = new Grader({
  locale: 'en-US',
  builtIns: { adverb: false },
  detectors: [cliche],
});

grader.grade('Pick the low-hanging fruit.').issues;
// [{ type: 'cliche', start: 9, end: 26 }]
```

Each function runs once per document, even on empty input. Return a single issue, an array or other synchronous iterable, or `null` or `undefined` for no matches. Custom issue types can be any nonblank string. Each result keeps only `type`, `start` and `end`. Invalid ranges, unknown built-in names and detector errors throw. Exact ties preserve built-in order followed by registration order. The constructor copies the detector list.

## Languages

### Display language

`en-US` is the only display language. Both builds export `issueLabels`, a read-only lookup for the 11 built-in issue types. Use the stable `type` code in application logic and supply your own labels for custom detectors.

[General Translation](https://generaltranslation.com/en-US/docs/cli/v12/reference/formats/ts-js-files) reads the [TypeScript catalog](src/messages/en-US.ts) for labels and validation messages. The [configuration](gt.config.json) sets `en-US` as the source with no translation targets. Keep the keys and `{name}` placeholders intact when editing messages. Both builds include the catalog locally. Grading requires no credentials and sends no text to a translation service.

### Input language

Set `locale` to a language tag accepted by `Intl.getCanonicalLocales`, such as `'es-MX'`, `'ar'` or `'ja'`. It defaults to `'en-US'`. The caller chooses the language. The grader does not infer it from the text.

- English locales share the same vocabulary and nine writing checks. Only `en-US` has a [development corpus](evals/README.md).
- For other locales, the score uses word length, numeric tokens and sentence length, omitting English vowel, vocabulary and clause rules. This is a rough structural estimate. Scores across languages are not directly comparable.
- With native segmentation, a missing ICU locale falls back to US English boundaries. Results can vary by runtime and ICU version.
- The `hard` and `veryHard` checks apply in every language. Add language-specific checks through `detectors`. Each sees the canonical locale, even if ICU uses fallback boundaries.

## Contract

- `score` is a whole-number estimate on a 1–18 scale. Zero means there are no words. A higher score means harder prose. The weights are hand-set and have not been calibrated against US school grades or reader comprehension.
- `letters` counts Unicode letter code points after NFC normalization. `words` counts tokens, including numbers. With the default English splitter, contractions, hyphenated compounds, decimals, email addresses and recognized URLs count as single tokens. Emoji and punctuation alone contribute no words.
- `sentences` counts segments with at least one word. With either built-in segmenter, each line starts fresh, including CRLF and Unicode line separators. Within a line, [the default English splitter](../en/src/segmenter.ts) uses surrounding words and punctuation to handle initials, abbreviations, lists, quotes and dialogue attribution. It normalizes tokens for matching while keeping offsets in the original string.
- `issues` contains only `{ type, start, end }`. Ranges are sorted by start, then longest first. They can overlap. Offsets are inclusive at the start and exclusive at the end, in UTF-16 units just like `String.prototype.slice`.

Invalid locale tags and unknown reading targets throw `RangeError`.

```ts
import { grade } from 'gt-grader';

grade('The book was published.', { locale: 'en-US', target: 'ACCESSIBLE' });
```

The optional `target` sets the thresholds for `hard` and `veryHard` findings. It leaves the score, counts and other writing checks unchanged. Only sentences with **12 or more words** can trigger these findings. Shorter sentences still count toward the document score. With both checks enabled, a difficult sentence gets one finding covering its trimmed range, including terminal punctuation.

| Target             | `hard` | `veryHard` |
| ------------------ | -----: | ---------: |
| `ACCESSIBLE`       |   8–11 |        12+ |
| `NORMAL` (default) |  10–13 |        14+ |
| `TECHNICAL`        |  14–17 |         18 |

[English writing rules](../en/src/rules.ts) identify `passive`, `adverb`, `intensifier`, `qualifier`, `filler`, `complex`, `weakVerbUse`, `hiddenAction` and `negativeOrIndirect`. They use local phrase and verb context. For example, “has written” and “has been written” differ, as do “a weekly report” and “it arrives weekly.” Editorial suggestions can be wrong, especially for participles that double as adjectives.

The [English package](../en) exposes each rule separately, including `@gt-grader/en/rules/passive`. The grader bundles those modules, so applications using `gt-grader` need no separate English installation.

## How English scoring works

[The shared formula](src/grade.ts) combines word and sentence length with [English scoring rules](../en/src/scoring.ts) for vowel runs, subject knowledge and embedded clauses. The issue count has no direct effect on the grade.

1. For each word, count letters and [runs of vowels](../en/src/vowels.ts) including `y` after removing accents. Apply a silent-ending adjustment for common final `e` and `ed` patterns. A word contributes `0.18` per letter beyond four (up to seven extra letters) and `0.52` per adjusted vowel run beyond one (up to four extra runs). Numeric tokens contribute `0.25`. Email addresses and common web prefixes have a fixed cost of `1`.
2. [Check for specialist usage](../en/src/terminology.ts). A technical term has a minimum word cost of `2.5`. If any term qualifies, set `prerequisite` to two for that sentence. Otherwise it is zero.
3. Compute the mean and root mean square (RMS) of those costs, including two extra costs of `0.3` to stabilize short samples. RMS gives extra weight to difficult words surrounded by easy ones.
4. Count up to four [clause cues](../en/src/syntax.ts). These include subordinators, a new subject after “that,” selected punctuation and comma-plus-conjunction pairs. A nested subject with its own verb can add two cues even when the relative pronoun is missing, as in “the map the guide drew showed the path.” Ignore cues too close to either end and suppress adjacent repeats.

```text
n = number of real words in the sentence
load = max(0, n - 3)
length = 0.31 × min(load, 24) + 0.15 × max(0, load - 24)
grade = min(18, 1 + 4 × mean + 1.5 × RMS + length + clauseCues + prerequisite)
score = round(sum(n × grade) / totalWords)
```

Use the unrounded sentence grade in the document average. Round each sentence grade separately for the target thresholds. Short specialist expressions can still score as easy even when the reader needs domain knowledge.

### When a word needs specialist knowledge

[The vocabulary](../en/src/vocabulary.ts) groups terms by subject. Two agents drafted and reviewed the vocabulary independently of the examples and scores. Integration added shared visual media cues, restored terms with multiple readings and refined which words supply context. Topic cues supply context and carry no penalty on their own. A term that has an ordinary reading needs a distinct clue from the same field within six tokens of the same sentence. Two ambiguous words can support each other when adjacent or joined by a conjunction. Repeating a word gives no extra evidence. Unambiguous terms and certain scientific word parts can stand alone.

This estimates how much background knowledge a general reader might need. A familiar word can have an unfamiliar sense and nearby topic words can be coincidental. The vocabulary has finite coverage. It does not measure a specific reader’s familiarity with a topic.

## Development

From the [workspace root](../..), use the pinned Node.js and pnpm versions and run `pnpm install --frozen-lockfile`. Run `pnpm --filter gt-grader build` to build just the grader and its English rules. Both outputs and the declarations are in `packages/grader/dist`. Run the remaining commands from `packages/grader`.

Run `pnpm lint` for Oxlint and Oxfmt, `pnpm typecheck` for the full project, `pnpm test` for contract and parity tests, `pnpm size` for minified and gzip bytes, and `pnpm eval` to measure the [development corpus](evals/README.md). Build artifacts and reports stay local. See [the agent workflow](AGENTS.md) for separate implementation, challenge-author and independent evaluation rounds.
