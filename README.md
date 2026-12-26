# gt.page

[gt.page](apps/page) is a browser word processor with live writing feedback. Its readability engine, [gt-grader](packages/grader), also works as a standalone JavaScript and TypeScript library.

## Start the editor

Use Node.js 26.15.1 and pnpm 12.29.0. From the repository root, run

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [gt.page locally](http://127.0.0.1:3010/). The startup command builds the English segmenter and grader before starting Vite. Restart it after editing either package.

See the [editor guide](apps/page/README.md) for local documents, custom rules and editor changes. For Google Docs, follow the [setup guide](apps/page/GOOGLE.md) and use `apps/page/.env.local`.

## Start the docs

Run `pnpm dev:docs` from the root to build the grader and start the TanStack Start docs app. Open the [gt.page guides](http://127.0.0.1:3012/page) or the [gt-grader guides](http://127.0.0.1:3012/grader). To follow editor links during development, run `pnpm dev` in another terminal.

Edit Markdown in [apps/docs/content](apps/docs/content). Start each guide with a title and a short paragraph, then use second-level headings for the table of contents. Add new guides to [the navigation](apps/docs/src/navigation.ts). Search and related links stay within the selected product. Both products open on their Quickstart and share the same Get Started, Guides and Reference sections. Record each guide’s last update date alongside its slug.

**Copy page** copies the guide’s Markdown source. Append `.md` to a guide URL to read the same text. Both products share [the guide index](http://127.0.0.1:3012/llms.txt) and [the full Markdown export](http://127.0.0.1:3012/llms-full.txt).

Run `pnpm build:docs` and `pnpm preview:docs` to check the [production build](http://127.0.0.1:3013/). The docs app expects its own origin, with `/page` and `/grader` at the root.

## Workspace

| Directory                          | Purpose                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| [apps/page](apps/page)             | The editor, document library, Google Docs integration and customizable preview                                            |
| [apps/docs](apps/docs)             | The TanStack Start documentation site for the editor and grader                                                           |
| [packages/grader](packages/grader) | The independently versioned `gt-grader` npm package, tests and [readability evaluations](packages/grader/evals/README.md) |
| [packages/en](packages/en)         | The English sentence and word splitter, bundled into both grader builds                                                   |

The editor imports `gt-grader` for live checks and reads `gt-grader/grade.ts` as source for the customizable preview. Both use the same workspace revision.

## Verify changes

Run `pnpm check` for lint, formatting, types, tests, grading evaluations and both production builds. Run `pnpm check:package` to install the packed grader offline in a temporary project and check the JavaScript, declarations and standalone TypeScript. CI runs both commands.

Use `pnpm build` and `pnpm preview` to serve the editor build on [port 3011](http://127.0.0.1:3011/). For grader work alone, use `pnpm --filter gt-grader check`. The public report is written to `packages/grader/reports/dev.json`.

## Release gt-grader

Only `packages/grader` is publishable. Choose its next version in [package.json](packages/grader/package.json) independently of the editor. From the root, run `pnpm --filter gt-grader check` and `pnpm check:package`. To inspect a release tarball, run `pnpm --filter gt-grader pack`.

For an authorized release, run `pnpm --dir packages/grader publish --access public` from the root. The prepack script builds the English splitter and bundles it into the grader. Consumers need no workspace packages or runtime dependencies.
