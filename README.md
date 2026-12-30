<div align="center">
  <a href="https://generaltranslation.com">
    <img src="apps/page/public/gt-logo.svg" alt="General Translation" width="64" height="64">
  </a>
  <h1>gt.page</h1>
  <p>A browser word processor with live readability feedback and writing rules you can customize.</p>
  <a href="apps/docs/content/page/index.md"><img alt="Editor guide" src="https://img.shields.io/badge/Editor%20guide-000000.svg?style=for-the-badge"></a>
  <a href="apps/docs/content/grader/api.md"><img alt="gt-grader API" src="https://img.shields.io/badge/gt--grader%20API-265BD6.svg?style=for-the-badge&amp;logo=typescript&amp;logoColor=white&amp;labelColor=000000"></a>
  <a href="#contributing"><img alt="Contribute" src="https://img.shields.io/badge/Contribute-750014.svg?style=for-the-badge&amp;logo=github&amp;labelColor=000000"></a>
</div>

## Quick Start

Use Node.js 26.15.1 and pnpm 12.29.0. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [gt.page locally](http://127.0.0.1:3010/) and choose **New document**. Your browser saves your draft and checks your writing as you type. No account or API key is required.

Type “The letter **was written** by Sam.” Click the blue highlight to see the passive voice suggestion. Change the sentence to “Sam wrote the letter.” The highlight disappears and the reading grade drops from 4 to 3.

## Documentation

- [Save a snapshot](apps/docs/content/page/documents.md) before a big rewrite so you can restore the original.
- [Set up Google Docs](apps/page/GOOGLE.md), then [open a file from Drive](apps/docs/content/page/google-docs.md) to edit the original or make a local copy.
- [Set grade ranges for sentence highlights](apps/docs/content/page/writing.md) and turn individual suggestions on or off under **Manage rules**.
- Use ChatGPT to [customize the editor](apps/page/README.md#change-the-editor-through-chat) or [write a rule](apps/page/README.md#write-a-rule-with-chatgpt). Try “Highlight repeated words like ‘the the’ in purple.”

## gt-grader

The editor’s [readability engine](packages/grader) also runs in JavaScript and TypeScript projects without network calls or runtime dependencies. [Install the package](apps/docs/content/grader/index.md) to try the same rewrite in code.

```ts
import { grade } from "gt-grader";

const text = "The letter was written by Sam.";
const { score, counts, issues } = grade(text);
console.log(score); // 4
console.log(counts); // { letters: 24, words: 6, sentences: 1 }
console.log(issues);
// [{ type: 'english.passive', range: { start: 11, end: 22 } }]

console.log(grade("Sam wrote the letter.").issues);
// []
```

Use each issue’s `range` to highlight the exact words with `text.slice(range.start, range.end)`. You can [choose plugins or write your own](apps/docs/content/grader/checks.md) and [use their findings to score a document](packages/grader/README.md#scoring-a-document-from-its-issues).

## Apps and Packages

| Project                      | Description                                                    |
| ---------------------------- | -------------------------------------------------------------- |
| [gt.page](apps/page)         | Document editor, library, Google Docs integration and previews |
| [gt-grader](packages/grader) | Readability scoring and configurable writing checks            |
| [@gt-grader/core](packages/core) | Language-independent grading, incremental sessions and plugin APIs |
| [@gt-grader/en](packages/en) | Dialect-neutral English segmentation, scoring and writing checks |
| [@gt-grader/en-us](packages/en-us) | US English configuration and issue labels |
| [gt.page Docs](apps/docs)    | TanStack Start site for the editor and grader guides           |

## Contributing

Run both [CI checks](.github/workflows/check.yml) from the repository root before opening a pull request.

```sh
pnpm check
pnpm check:package
```

`pnpm check` runs lint, formatting, type checks, tests, [readability evaluations](packages/grader/evals/README.md) and production builds. `pnpm check:package` tests offline installs of the three libraries, separately and together, including their JavaScript and TypeScript declarations.

<details>
<summary><strong>Write error messages</strong></summary>

gt.page and gt-grader share [GT’s five-part checklist](https://github.com/generaltranslation/gt/pull/1412). Say `whatHappened` and give a concrete `fix`, a `wayOut` or both. Include `why` when the cause is known and `reassurance` when you can confirm what is safe. Write each field as a complete sentence.

- For gt.page, follow the [editor catalog example](apps/page/README.md#writing-error-messages).
- For gt-grader, add an entry to [the validation catalog](packages/core/src/errors.ts) and use its key, for example `throw new RangeError(errorMessage('invalidScore'))`. Preserve the exception type and any underlying cause. Let exceptions from caller-provided functions propagate unchanged.

Run `pnpm check:errors` at the root to check both projects. Each project also runs the [shared check](scripts/check-errors.mts) during lint. It flags missing recovery steps, common vague phrases and inline error text. Verify that the suggested action works for the actual failure.

</details>

<details>
<summary><strong>Develop the editor</strong></summary>

`pnpm dev` builds all four libraries before starting Vite. Restart it after editing a library. The editor, customization preview and grading worker use the public `gt-grader` and `gt-grader/plugins` exports. Customize the grader in [grading/analyze.ts](apps/page/src/grading/analyze.ts).

Put [Google Docs settings](apps/page/GOOGLE.md) in `apps/page/.env.local`. Run `pnpm build` and `pnpm preview` to [preview the editor](http://127.0.0.1:3011/).

</details>

<details>
<summary><strong>Run and edit the docs</strong></summary>

Run `pnpm dev:docs`, then open the [gt.page guides](http://127.0.0.1:3012/page) or the [gt-grader guides](http://127.0.0.1:3012/grader). Keep `pnpm dev` running in another terminal to follow links to the editor.

Edit Markdown in [apps/docs/content](apps/docs/content). Start each guide with a title and a short paragraph, then use second-level headings for the table of contents. Add the guide’s slug and last update date to [the navigation](apps/docs/src/navigation.ts).

**Copy page** copies the guide’s Markdown source. Append `.md` to a guide URL to read the same text. Both products share [the guide index](http://127.0.0.1:3012/llms.txt) and [the full Markdown export](http://127.0.0.1:3012/llms-full.txt).

Run `pnpm build:docs` and `pnpm preview:docs` to [preview the docs](http://127.0.0.1:3013/). The docs site expects its own origin with `/page` and `/grader` at the root.

</details>

<details>
<summary><strong>Check and release gt-grader</strong></summary>

Run `pnpm --filter gt-grader check` to check the grader alone. The evaluation report goes to `packages/grader/reports/dev.json`.

The [grader](packages/grader/package.json), [core](packages/core/package.json), [English](packages/en/package.json) and [US English](packages/en-us/package.json) packages are independently installable and released together. See the [Changesets release guide](.changeset/README.md) for the version policy, local checks and npm publishing setup.

Run `pnpm bench:grader` to measure [warm throughput, cold starts and package sizes](packages/grader/evals/README.md#performance-benchmarks). The command also measures median time, words per second and peak process memory on long documents. Use `pnpm size` for just the bundle and package sizes. Pull requests and releases fail on [large performance regressions](.changeset/README.md#performance-checks). The [compatibility workflow](.github/workflows/compatibility.yml) exercises packed consumers in Node.js and browser bundles.

The grader bundles US English and includes individual checks in `gt-grader/plugins`. Import `Grader` from `@gt-grader/core` to configure your own languages. The `@gt-grader/en-us` package exports `enUS` and `issueLabels`, built on the shared `en` configuration in `@gt-grader/en`. Use `enUS.rules` for sentence checks, `enUS.scoring.sentence` for scoring, and `@gt-grader/en/segmenter` for segmentation alone.

</details>

## License

All original gt.page code and documentation are available under the [MIT License](LICENSE.md). The bundled Katagami fonts retain their [SIL Open Font License](apps/page/public/fonts/Katagami-OFL.txt), also included in [the docs app](apps/docs/public/Katagami-OFL.txt).
