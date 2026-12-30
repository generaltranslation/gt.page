# Working in the gt.page workspace

Use the Node.js and pnpm versions pinned in the root and run `pnpm install --frozen-lockfile` there. Keep a single lockfile. Run `pnpm check` and `pnpm check:package` from the root before handing off workspace changes.

- For the editor, read [the app instructions](apps/page/AGENTS.md). App-relative paths start at `apps/page`.
- For the grader, core engine or English packages, read [the grading instructions](packages/grader/AGENTS.md). Grader-relative paths start at `packages/grader`. The engine lives in `packages/core`, the shared English code in `packages/en` and the US English configuration in `packages/en-us`.
- Keep the editor on the grader's public exports. All four library packages must run without the editor, workspace links or external runtime dependencies.
- Keep credentials, blind corpora, generated files and reports out of Git.
