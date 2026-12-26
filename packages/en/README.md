# @gt-grader/en

Split English text into sentences and words synchronously, without loading a model or a dictionary. The package runs on its own and also supplies the English boundaries for `gt-grader`.

From the workspace root run `pnpm install --frozen-lockfile` and `pnpm --filter @gt-grader/en build`. A full `pnpm build` also builds this package.

```ts
import { segment, type Sentence, type Word } from '@gt-grader/en';

const text = 'Dr. Lee can’t wait. We can.';
const sentences: Sentence[] = segment(text);
const first: Word[] = sentences[0].words;
first.map((word) => word.form); // ['dr', 'lee', "can't", 'wait']
text.slice(first[2].start, first[2].end); // 'can’t'
```

Each sentence has `start`, `end` and `words`. Each word has `start`, `end` and `form`. All ranges are half-open UTF-16 offsets in the original input. Word forms are lowercased, NFC-normalized and use standard apostrophes and hyphens for matching.

A line break always ends the current sentence. Empty lines and lines without words are skipped. Sentence ranges include terminal punctuation and omit surrounding whitespace. Abbreviations, quoted speech and names depend on context, so ambiguous prose can yield unexpected splits.

## Counting conventions

- Hyphenated compounds and contractions stay together, including adjacent apostrophes and hyphens in `jack-o’-lantern`. Soft hyphens and word joiners remain in the original range and are omitted from the matching form.
- Decimal numbers, fractions such as `½` and `3/4`, mixed numbers written without a space, and signed scientific exponents count as single tokens. An en dash separates range endpoints.
- A superscript immediately following sentence punctuation is treated as a note marker. A closing parenthesis outside a URL stays outside the word span.

Run `pnpm --filter @gt-grader/en test` for the package tests. From the workspace root, `pnpm test` also checks integration with the grader, and `pnpm eval` runs the public development corpus.
