# gt.page

A browser-based writing editor with live readability feedback and an editable TypeScript codebase. This private v0 runs locally.

## Run it

Use Node 26.15.1 and pnpm 12.29.0. Check out `gt-page` and `gt-grader` side by side. Build the unpublished grader first so its `dist/index.js`, `dist/index.d.ts` and `dist/grade.ts` exist.

```sh
cd ../gt-grader
pnpm install --frozen-lockfile
pnpm build
cd ../gt-page
pnpm install --frozen-lockfile
pnpm dev
```

Open [gt.page locally](http://127.0.0.1:3010/). The dependency `link:../gt-grader` makes pnpm create a symlink at `node_modules/gt-grader`. This checkout was tested against grader revision `04f8695`. Rebuild the grader and restart the dev server after changing its sources.

## Try it

- Drag the inside edge of **Library**, **Customize**, or **Writing** to resize it. The browser remembers each width separately. Double-click an edge to restore its automatic width. With the divider focused, use the arrow keys to resize or Enter to reset.
- Open **The shape of language**. Click a highlighted phrase or a suggestion in **Writing**. Use **Manage rules** to switch reading targets, toggle individual checks or add a phrase with a suggested replacement.
- Click **New document**, type a title and press Enter. Use the formatting toolbar or standard bold, italic, underline and undo shortcuts. Search titles and text with ⌘K or Ctrl+K.
- Use **Version history** to save up to 25 manual snapshots per document. Restoring a snapshot first saves your current draft. **Export → gt.page (.json)** makes a backup you can import as a new document. Markdown (.md), HTML and plain text are available for sharing. Markdown exports embed images at the end of the file. Some viewers block embedded images or HTML underlining.
- Open **Customize** and choose **Continue with ChatGPT**. Ask for a change and try it on the sample. You can refine it in chat, inspect the edited files, or edit **Source** directly. **Keep changes** saves the custom editor locally. **Discard** returns to the last saved version. [Safe mode](http://127.0.0.1:3010/?safe=1) skips your custom build.

## Customize with ChatGPT

Run the app on `http://127.0.0.1:3010`. Sign in on OpenAI’s site and grant permission to use your plan. Choose a model from your account that supports structured output. Try “Add a gt-grader check for the phrase ‘at this point in time’ and suggest ‘now’.” Follow up with “Make that highlight teal.” The current editor source includes the toolbar, document view, styles, grading worker and linked `gt-grader.ts`. The host, storage and sign-in service stay outside the editable sandbox.

Each request sends the editable source, compiler diagnostics, prompt and recent customization messages to OpenAI. The app does not attach your documents or version history. Keep secrets out of prompts and editor code. Only keep changes you trust, since a saved editor can read documents you open. Closing Customize clears the chat and unkept changes.

The local server uses [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source) and the Responses API with streaming and `store: false`. Eligible requests use your ChatGPT plan or credits. [Manage usage](https://chatgpt.com/settings/usage) in ChatGPT. OAuth credentials stay on the local server in owner-only files under `~/.config/gt-page/chatgpt/`. The browser has an HttpOnly session cookie. **Disconnect** clears the credentials and attempts to revoke the renewable session. The registration and host ID remain available for reconnecting.

Keep the server bound to loopback. The local sign-in flow requires `127.0.0.1` and a callback at `/auth/callback`. Offering ChatGPT plan usage on a public website requires [separate approval from OpenAI](https://openai.com/form/sign-in-with-chatgpt-interest/).

## Architecture

- TanStack Start and Vite serve a small HTML shell. The editor route uses client rendering so the browser can choose its saved version before mounting. React handles the surrounding controls and ProseMirror owns the editable DOM.
- The default editor starts without loading the source editor or compiler. A worker runs the linked `gt-grader` package after edits. `src/grading/document.ts` maps UTF-16 positions across marks and blocks. Late results are discarded.
- **Customize** loads the editor, grader integration, and the linked package’s standalone TypeScript scorer. Sucrase compiles edits in the browser. The sandbox gets prebuilt React, ProseMirror, and the icons the default editor uses. The compiled result is cached locally for the next visit. User edits never modify the checkout.
- The host keeps the document library, persistence, export and recovery controls. Custom editor code must preserve the `PageProps` contract and save documents compatible with the host schema. It runs in a sandboxed iframe with a private message port. Only keep code you trust. A kept editor can see and edit the document you open. A broken variant can still hang a tab.
- `src/storage.ts` defines the document store interface. This version uses IndexedDB. Rules, preferences and the custom build live in local storage. Storage is specific to a browser profile and origin. Avoid editing the same draft in multiple tabs. Clearing site data erases local work. Back up important drafts. Cloud collaboration and GT version control are future work.
- Katagami Text and Mono load from General Translation’s hosted font files with system fallbacks. Font binaries are excluded from the repository. The sample illustration is generated by `node scripts/landscape.mjs`.

## Checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm preview
```

The production preview runs on [port 3011](http://127.0.0.1:3011/) with separate browser storage. The dev and build scripts generate `public/vendor.js` locally. Restart the server after adding imports for new sandbox icons.
