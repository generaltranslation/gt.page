# API reference

Call `grade` to check a single string or create a `Grader` to reuse your settings.

## Usage

Both examples run locally without a network connection.

```ts
import { grade, Grader } from 'gt-grader';

const text = 'The letter was written by Sam.';
const result = grade(text);

const grader = new Grader({ target: 'ACCESSIBLE' });
const draft = grader.grade(text);
```

## Parameters

`grade(text, options)` and `grader.grade(text)` take a plain text string. The optional second argument to `grade` accepts the same settings as `new Grader(options)`.

| Option      | Default        | Purpose                                                                  |
| ----------- | -------------- | ------------------------------------------------------------------------ |
| `locale`    | `'en-US'`      | Input language                                                           |
| `segmenter` | Locale default | Word and sentence boundaries                                             |
| `target`    | `'NORMAL'`     | [Sentence difficulty thresholds](/grader/checks#choose-a-reading-target) |
| `builtIns`  | `true`         | [Which checks run](/grader/checks#select-checks)                         |
| `detectors` | `[]`           | Additional custom checks                                                 |

## Returns

Both calls return a `ReadabilityResult` synchronously.

| Field       | Meaning                                              |
| ----------- | ---------------------------------------------------- |
| `score`     | Difficulty from 1 to 18, or 0 for text without words |
| `letters`   | Unicode letters counted after NFC normalization      |
| `words`     | Word count, including numbers                        |
| `sentences` | Sentences containing at least one word               |
| `issues`    | Array of `{ type, start, end }` findings             |

Higher scores indicate harder prose. Each finding uses UTF-16 offsets into the original string. Pass them to `text.slice(start, end)` to get the flagged words. Ranges can overlap. Use `issueLabels[type]` for the English name of a built-in check.
