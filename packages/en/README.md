# @gt-grader/en

Use English text analysis on its own or through `gt-grader`. Both entry points support ES modules and TypeScript. Importing the segmenter alone loads no writing checks or specialist vocabulary.

```sh
npm install @gt-grader/en
```

The `gt-grader` package bundles US English. The language-independent `@gt-grader/core` accepts it explicitly through `languages: [enUS]`.

## Public imports

| Import                    | Exports                                                        |
| ------------------------- | -------------------------------------------------------------- |
| `@gt-grader/en`           | `enUS` and `issueLabels`                                       |
| `@gt-grader/en/segmenter` | `segment`, `normalizeWord` and the `Sentence` and `Word` types |

## Segment English text

```ts
import { segment, normalizeWord, type Sentence } from '@gt-grader/en/segmenter';

const sentences: Sentence[] = segment('We left. She stayed.');
sentences.length; // 2
normalizeWord('CAN’T'); // "can't"
```

## Use with the core

Run `npm install @gt-grader/core @gt-grader/en` to use the two packages together. Keep their versions in sync.

```ts
import { enUS, issueLabels } from '@gt-grader/en';
import { Grader } from '@gt-grader/core';

const grader = new Grader({ languages: [enUS] });
const { issues } = grader.grade('It was quickly reviewed.');
issues.map(({ type }) => type); // ['english.passive', 'english.adverb']
issues.map(({ type }) => issueLabels[type]); // ['Passive voice', 'Adverb']
issueLabels['difficulty.hard']; // 'Hard to read'
```

`issueLabels` provides read-only US English names for all 11 built-in checks. Each key matches the full `type` that the grader returns. Unknown codes return `undefined`. For a custom check, extend the labels with its complete code, for example `{ ...issueLabels, 'draft.todo': 'Unfinished draft' }`.

If you extend `enUS` with `{ ...enUS, rules: { ...enUS.rules, probe } }`, the original English checks still produce `english.*` findings. Your new check produces `language.probe`.

## Run one rule

```ts
import { enUS, issueLabels } from '@gt-grader/en';

const text = 'We waited. The report was quickly reviewed.';
for (const sentence of enUS.segmenter(text)) {
  for (const { type, start, end } of enUS.rules.passive(text, sentence)) {
    console.log(issueLabels[type]); // 'Passive voice'
    console.log(text.slice(start, end)); // 'was quickly reviewed'
  }
}
```

Pass the original document and one sentence. Each matcher returns `{ type, start, end }` findings. The type matches the qualified code returned by the grader, such as `english.passive`. The grader groups the offsets under `range`.

The nine methods on `enUS.rules` are `passive`, `adverb`, `complex`, `filler`, `hiddenAction`, `intensifier`, `negativeOrIndirect`, `qualifier` and `weakVerbUse`. To use a subset with the core, pass the selected methods as the language's rules.

```ts
import { Grader } from '@gt-grader/core';
import { enUS } from '@gt-grader/en';

const { passive, adverb } = enUS.rules;
const grader = new Grader({
  languages: [{ ...enUS, rules: { passive, adverb } }],
});
grader.grade('It was quickly reviewed.').issues.map(({ type }) => type);
// ['english.passive', 'english.adverb']
```

The default sentence difficulty checks remain active. If you're using the bundled grader, select plugin factories from `gt-grader/plugins` instead.

## Adjust sentence scores

```ts
import { enUS } from '@gt-grader/en';

const text = 'The photon was detected because the sensor worked.';
for (const { words } of enUS.segmenter(text)) {
  const scoring = enUS.scoring.adjustments(text, words);
  scoring.sentenceCost; // 3 for one clause cue and a specialist term
  scoring.wordCost(1, 0.36); // 2.5 for 'photon' after the specialist minimum
}
```

Pass the words of one sentence at a time. `wordCost(index, lengthCost)` applies the English adjustments to the supplied base cost. By default, the grader handles numeric tokens and URLs separately, calculates the sentence grade and takes the word-weighted document average.

## Sentence and word boundaries

Each sentence has `start`, `end` and `words`. Each word has `start`, `end` and `form`. Ranges are half-open UTF-16 offsets in the original input. Word forms are lowercase, NFC-normalized and use standard apostrophes and hyphens for matching.

A line break always ends the current sentence. Empty lines and lines without words are skipped. Sentence ranges include terminal punctuation and omit surrounding whitespace. Abbreviations, quoted speech and names depend on context, so ambiguous prose can yield unexpected splits.

- Hyphenated compounds and contractions stay together, including adjacent apostrophes and hyphens in `jack-o’-lantern`. Soft hyphens and word joiners remain in the original range and are omitted from the matching form.
- Decimal numbers, fractions such as `½` and `3/4`, mixed numbers written without a space, and signed scientific exponents count as single tokens. An en dash separates range endpoints.
- A superscript immediately following sentence punctuation is treated as a note marker. A closing parenthesis outside a URL stays outside the word span.

## Compatibility

Use an ES module environment with ES2022 and `Intl.Segmenter`. We test Node.js 22, 24 and 26 and browser bundles in Chromium, Firefox and WebKit. For TypeScript, use 5.9 or later with `NodeNext` or `Bundler` module resolution.

`gt-grader`, `@gt-grader/core` and `@gt-grader/en` use the same version. Patch releases preserve public imports, issue codes, result fields and UTF-16 offset conventions. Bug fixes can affect individual matches or grades. During 0.x, intentional scoring or threshold changes and breaking API changes require at least a minor release with migration notes. Pin the package versions and runtime, including ICU data, for reproducible results.

## License

MIT. The full license is included in `LICENSE.md`.
