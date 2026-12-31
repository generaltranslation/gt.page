<div align="center">
  <a href="https://generaltranslation.com">
    <img src="apps/page/public/gt-logo.svg" alt="General Translation" width="64" height="64">
  </a>
  <h1>GT Page</h1>
  <p>Open-source, AI-native writing tools by <a href="https://generaltranslation.com">General Translation</a></p>
  <a href="apps/docs/content/page/index.md"><img alt="Editor guide" src="https://img.shields.io/badge/Editor%20guide-000000.svg?style=for-the-badge"></a>
  <a href="apps/docs/content/grader/api.md"><img alt="gt-grader API" src="https://img.shields.io/badge/gt--grader%20API-265BD6.svg?style=for-the-badge&amp;logo=typescript&amp;logoColor=white&amp;labelColor=000000"></a>
  <a href="LICENSE.md"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-750014.svg?style=for-the-badge&amp;labelColor=000000"></a>
</div>

<br/>

GT Page is an open-source desktop word processor. Start a draft, review readability suggestions as you type and save versions on your computer. Writing and grading work offline without an account.

<img src=".github/assets/gt-page.png" alt="A GT Page document with highlighted phrases, writing suggestions beside the text and a reading grade of 8">

## Run GT Page

The [web editor](https://gt.page/) offers a desktop download for your operating system at the top of the Library. See [all downloads](https://gt.page/downloads) for macOS, Windows and Linux builds.

Use Node.js 26.15.1 and pnpm 12.29.0 in the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Use `pnpm start` to reopen the built app, or `pnpm package:desktop` to make a standalone application for your computer. You can also [open the web editor](https://gt.page/) or run it locally with `pnpm dev:web`.

Both apps use the same editor and `gt-grader`. Paste a public GitHub file or documentation link into either app to open Markdown without connecting an account. Connect [Google Docs](apps/page/GOOGLE.md) to create documents in Drive, reopen recent files and save edits to the originals. Each app keeps its own Library of local drafts.

On desktop, [connect GitHub](apps/page/GITHUB.md) to save several Markdown files together on a writing branch or edit an open pull request locally until you choose to push. You can also [connect ChatGPT](apps/page/README.md#suggested-fixes-with-chatgpt) to review proposed fixes beneath the grader’s comments.

See [desktop setup](apps/desktop/README.md) and the [editor guide](apps/page/README.md). Run `pnpm bench:app --target both --check` to [measure startup, typing, live grading and reopening a draft](apps/desktop/bench/README.md).

[Check with Pangram](apps/page/README.md#check-with-pangram) in the desktop app to review passages your Pangram account flags as likely AI-generated. Each check uses API credits. Local grading continues to work offline.

## The gt-grader readability engine

`gt-grader` scores how hard a text is to read according to the US-standard [automated readability index](https://en.wikipedia.org/wiki/Automated_readability_index) and flags phrases to improve. It runs in Node.js and the browser with no network calls or runtime dependencies. `@gt-grader/core` is fully configurable, down to the language, tokenizer, and scoring algorithm. Use the built-in checks or [write your own plugin](apps/docs/content/grader/checks.md).

```ts
import { grade } from 'gt-grader';

const text = 'The report was quickly reviewed by the committee.';
const { score, issues } = grade(text);

console.log(score); // 6

for (const { type, range } of issues) {
  console.log(type, text.slice(range.start, range.end));
}
// english.passive was quickly reviewed
// english.adverb quickly
```

## Apps and Packages

<pre>
<a href="apps/desktop">GT Page</a>                Electron app and performance tests
<a href="apps/page">Editor</a>                 Shared workspace and web app
<a href="packages/grader">gt-grader</a>              Readability engine
├── <a href="packages/core">@gt-grader/core</a>    Language-independent grading
├── <a href="packages/en">@gt-grader/en</a>      Rules shared by English dialects
└── <a href="packages/en-us">@gt-grader/en-us</a>   US English rules
<a href="apps/docs">docs</a>                   Guides for GT Page and gt-grader
</pre>

## License

All original GT Page code and documentation are available under the [MIT License](LICENSE.md). The bundled Katagami fonts retain their [SIL Open Font License](apps/page/public/fonts/Katagami-OFL.txt), also included in [the docs app](apps/docs/public/Katagami-OFL.txt).
