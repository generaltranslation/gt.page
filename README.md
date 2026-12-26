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
- [Choose a reading target](apps/docs/content/page/writing.md) and turn individual suggestions on or off under **Manage rules**.
- Use ChatGPT to [customize the editor](apps/page/README.md#change-the-editor-through-chat) or [write a rule](apps/page/README.md#write-a-rule-with-chatgpt). Try “Highlight repeated words like ‘the the’ in purple.”

## gt-grader

The editor’s [readability engine](packages/grader) also runs in JavaScript and TypeScript projects without network calls or runtime dependencies. [Build and install the package](apps/docs/content/grader/index.md) to try the same rewrite in code.

```ts
import { grade } from 'gt-grader';

console.log(grade('The letter was written by Sam.').issues);
// [{ type: 'passive', start: 11, end: 22 }]

console.log(grade('Sam wrote the letter.').issues);
// []
```

Each issue points to the exact words to highlight with `text.slice(start, end)`. [Configure the checks](apps/docs/content/grader/checks.md) or [add your own detector](packages/grader/README.md#adding-a-detector).

## Apps and Packages

| Project                      | Description                                                    |
| ---------------------------- | -------------------------------------------------------------- |
| [gt.page](apps/page)         | Document editor, library, Google Docs integration and previews |
| [gt-grader](packages/grader) | Readability scoring and configurable writing checks            |
| [@gt-grader/en](packages/en) | English segmentation, scoring rules and writing checks         |
| [gt.page Docs](apps/docs)    | TanStack Start site for the editor and grader guides           |

## Contributing

Run both [CI checks](.github/workflows/check.yml) from the repository root before opening a pull request.

```sh
pnpm check
pnpm check:package
```

`pnpm check` runs lint, formatting, type checks, tests, [readability evaluations](packages/grader/evals/README.md) and production builds. `pnpm check:package` tests offline installs of both packages, including the grader’s JavaScript, declarations and standalone TypeScript.

<details>
<summary><strong>Develop the editor</strong></summary>

`pnpm dev` builds both packages before starting Vite. Restart it after editing either package. The editor imports `gt-grader` for live checks and uses `gt-grader/grade.ts` from the same build for [custom editor previews](apps/page/README.md#change-the-editor-through-chat).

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

Only `packages/grader` is publishable. Choose its next version in [package.json](packages/grader/package.json) independently of the editor. Run both checks above and inspect the tarball with `pnpm --filter gt-grader pack`.

For an authorized release, run `pnpm --dir packages/grader publish --access public` from the root. The prepack script bundles the English package into the grader so consumers need no workspace links.

</details>
