# gt.page

A browser-based word processor with live readability feedback and an editable TypeScript codebase.

## Run it

Use Node 26.15.1 and pnpm 12.29.0. Run these commands from the [workspace root](../..).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [gt.page locally](http://localhost:9463/). The root command builds [gt-grader](../../packages/grader) and starts the editor. Restart it after changing grader sources. Paths below are relative to `apps/page`.

## Try it

- Paste a public HTTPS URL on its own in the editor or put `gt.page/` before it. Try the [General Translation quickstart](https://gt.page/https://generaltranslation.com/en-US/docs/platform/core/v12/quickstart). gt.page opens the site's Markdown in a local draft. Direct links to `.md`, `.mdx` and `.markdown` files also work. See [Open Markdown from a website](../docs/content/page/documents.md#open-markdown-from-a-website).
- Put `gt.page/` before a public or private GitHub Markdown file URL. Try [gt.page/https://github.com/facebook/react/blob/main/README.md](https://gt.page/https://github.com/facebook/react/blob/main/README.md). You can also paste the URL into the editor. For private files, sign in with GitHub or use a fine-grained token. Reopening the link resumes your local draft. On a branch you can write to, choose **Commit**, review the changes and choose **Commit changes**. See [GitHub OAuth App setup and the single-repository token option](GITHUB.md).
- Paste raw Markdown into a local draft or choose **Import document** from the document menu to open a `.md`, `.markdown` or `.mdx` file. The file type appears beside the document name. Edit the text, then choose **Copy as MDX**, **Download MDX** or **Download Markdown** from the same menu. See [Edit Markdown from GitHub](../docs/content/page/documents.md#edit-markdown-from-github).
- Choose **MDX** in the toolbar to insert JSX or edit the document source. In the quickstart, switch between package managers, edit an install command, then choose **⋯ → Edit JSX source** to see the change. See [Edit JSX in MDX](../docs/content/page/documents.md#edit-jsx-in-mdx).
- Put `gt.page/` before a Google Docs URL, paste it on its own in a local draft or choose **Connect Google Docs** in the Library. Sign in to Google when prompted. If asked, select the linked file in Drive. Links with `?tab=t.1` open that tab. Supported edits save automatically to the original. Wait for **Saved to Google** before closing the browser tab. Local documents still save automatically on this device. The app owner [configures Google access once](GOOGLE.md).
- Choose **Connect ChatGPT** in the Library. Add a request in the desktop app and send it. Keep the original gt.page tab open.
- Choose **New folder** beside **Documents** to organize local drafts. Drag a file onto a folder or between files in another folder. On touchscreens, drag the file icon. Drop on **Documents** or just below the last row to return to the top level. You can also choose **Move** from the file’s menu.
- Use the arrow keys to navigate files and expand or collapse folders. Press Alt (Option on Mac) and ↑ or ↓ to reorder a file within its folder. The browser remembers your folders and file order.
- Start typing on the blank page or click **New document**. To make a title, select text in a paragraph or place the caret on an empty line, then choose **Normal text → Title**. Press Enter at the end of a title to continue in normal text.
- Select text or place the caret where you want to type. Click **Font size** beside the text style to choose a preset or type a point size and press Enter. Use **−** or **+** to change each size by one point. For the keyboard shortcuts, hold ⌘ + Shift (Ctrl + Shift on Windows and Linux) and press comma to shrink or period to enlarge.
- A local file takes its name from a Title block or the opening words as you type. To set a fixed name, click the file name and choose **Rename**. Clear the name to resume automatic naming.
- Drag the inside edge of **Library** to resize it. The browser remembers the width. Double-click the edge to restore its automatic width. With the divider focused, use the arrow keys to resize or Enter to reset.
- Open **The shape of language**. Click a highlight to see its writing suggestion beside the text. Nearby suggestions stack in document order. On small screens the cards appear below the document. Choose the readability indicator at the top right, then **Manage rules** to set the starting grades for **Hard to read** and **Very hard to read** or toggle checks.
- Right-click a word, selection, link, image or writing highlight for editing actions. Press Shift+F10 to open the menu from the keyboard. Hold Shift while right-clicking for the browser’s own menu, including spelling suggestions.
- Use the arrow keys to move through menus and saved versions. In a dialog, Enter runs the primary action, including **Delete**. Tab to choose a different action or press Escape to cancel.
- Use **Version history** to save up to 25 manual snapshots per document. A draft that matches the latest snapshot isn’t saved again. Restoring a snapshot first saves your current draft.
- Ask ChatGPT to preview a change, refine it and say “keep it” or “discard it.” The preview also includes **Keep changes** and **Discard**. A saved build applies to local documents you open in this browser. Google documents and private GitHub drafts use the built-in editor.

## Change the editor through chat

In the [local editor](http://localhost:9463/), click **Connect ChatGPT** in the left sidebar. Approve opening the desktop app if prompted. Check the draft, append a request and send it. For example, try

> Make the section headings teal and show me a preview.

- **ChatGPT** opens a desktop conversation and browser tab with [WebMCP site tools](https://learn.chatgpt.com/docs/webmcp). Use that tab for follow-ups. If the companion tab has already connected, reopening the same link will fail.
- **Copy prompt instead** lets you use an existing conversation with local browser access when your browser does not launch the app. Cloud-only chat sessions cannot reach a loopback URL.

The local server connects ChatGPT’s browser back to your original tab even if the two use different profiles. The invitation works once and expires after five minutes. Choosing **Disconnect ChatGPT**, closing either tab or reloading either tab ends access. A connection lasts at most 30 minutes or two minutes without a heartbeat from the original tab. Keep the invitation private. No API key, terminal command or MCP configuration is needed to connect.

This pairing works on the local HTTP server at `127.0.0.1` or `localhost`. On HTTPS, ChatGPT opens an independent copy in its own browser profile. Changes made there stay in that profile.

### Write a rule with ChatGPT

After connecting, try asking

> Flag repeated words such as “the the” in purple. Ignore punctuation between sentences. Preview it with a few examples.

The editor shows the sample, highlights and detector code. Ask for revisions in chat, then say “keep it” or click **Keep rule**. **Discard** leaves the saved version alone. Open the grade at the top right and choose **Manage rules** to turn checks on or off. You can ask ChatGPT to edit a saved rule by name or delete it. Custom suggestions appear alongside built-in checks and leave the reading grade unchanged.

The rule tools accept a synchronous TypeScript function. For example, this detector returns UTF-16 offsets with an exclusive end.

```ts
function* detect(text: string) {
  for (const m of text.matchAll(/\b(\w+)[ \t]+\1\b/gi)) {
    yield { start: m.index!, end: m.index! + m[0].length };
  }
}
```

Use `list_rules` and `read_rule` for saved checks. `test_rule` runs code on a supplied sample. `create_rule` and `update_rule` open a temporary preview. `preview_rule` tries a different sample. Each successful preview gets a fresh ID. `save_rule` requires the current `previewId`. `discard_rule_preview` closes a preview and `delete_rule` removes a saved rule.

The editor uses the full issue type for labels, highlights and disabled checks. For example, `english.adverb` and `custom.adverb` can be toggled independently. Rule tools use the saved rule ID (`adverb` in this example) and the editor adds the `custom.` prefix to its findings. The `hard` and `veryHard` threshold settings control `difficulty.hard` and `difficulty.veryHard`.

Rule source and metadata live in IndexedDB in the editor’s browser profile. Previews stay in memory. ChatGPT sees the prompt, code and examples used in chat. The rule tools have no operation for reading the open document. Typing runs checks locally without calling a model. Clearing site data removes saved rules.

The first test or active custom check loads Sucrase and QuickJS WebAssembly in a separate worker. Each evaluation has its own runtime with a 16 MiB heap limit, a 150 ms execution budget and a worker timeout. Detectors get plain text with line breaks between blocks. They have no browser, storage or network APIs. The editor accepts up to 20 rules, 16,384 UTF-16 units of source per rule, and 500 nonempty, single-line matches per rule. Custom checks skip documents over one million UTF-16 units and limit combined highlights to 1,000 matches and one million units. Failed checks are identified in **Manage rules**.

### Controls, storage and recovery

WebMCP and the authenticated local MCP route share the tools in [toolDefinitions.ts](src/remix/toolDefinitions.ts). Use `get_editor_state` and `read_editor_source` to inspect virtual editor files. `preview_editor_changes` accepts exact replacements or complete files and runs a trial on sample text. A later edit builds on that trial. `save_editor_preview` requires its exact ready revision ID. `discard_editor_preview` drops it. `undo_editor_change` restores the previous saved build once in the same tab, including after reload. The file menu also offers **Undo editor change** and **Restore default editor** when available. [Safe mode](http://localhost:9463/?safe=1) skips saved code, including custom rules, and disables ChatGPT tools.

The tools expose virtual source, status and compiler feedback. They have no document, disk or credential tools. Your AI service can receive prompts, requested source and other browser context it can see. Keep secrets out of source. Only save code you trust because a saved editor can read and change local documents. When paired, compilation, draft storage and the saved editor stay in the original browser.

## Architecture

- The [integration registry](src/library/integrations.ts) belongs to one workspace. The address bar and [paste handler](src/workspace/useDocumentLinks.ts) both use its `resolve` method. Each provider validates its own URLs and returns a canonical link without making a request. Only a matching link can be opened. The host handles cancellation and prompts for user actions.
- To add a provider, implement `DocumentSource` for local imports or `DocumentIntegration` for a connected service and register it in `createIntegrations`. Return a new draft, a saved draft ID or a live session from `open`. Return `prompt` to resume after a click or `authorize` to reuse the provider’s sign-in dialog. Honor the abort signal before publishing a result. Return the active source from `current` and keep credentials out of URLs, documents and editor props. The [GitHub adapter](src/library/githubIntegration.ts) saves reviewed commits. The [Google Docs adapter](src/library/googleIntegration.ts) flushes a live session. Provider-specific sign-in endpoints can coexist with the shared document route.
- The [web importer](src/library/markdownIntegration.ts) runs after GitHub and Google Docs. It requests the public path without cookies, query parameters or fragments. If a browser request fails, the [server retry](src/library/markdownDownload.server.ts) can read a direct Markdown file over HTTPS on port 443. It connects to a public IPv4 address, skips redirects and limits the response to 2 MB.
- All integrations work without a gt.page account. The [optional account sync contract](ACCOUNT_SYNC.md) describes how a future General Translation or self-hosted backend can provide cross-device access. There is no account sync service in this build.
- TanStack Start serves the header, library controls and default formatting toolbar in the initial HTML. These controls stay inert while the browser opens IndexedDB. Saved custom editors supply their own toolbar. Document titles, content, save status and grades come from the browser. React handles the controls and ProseMirror owns the editable DOM.
- The default editor starts without loading the source editor or compiler. Its worker keeps a `gt-grader` session per editor and receives UTF-16 edits after the initial text snapshot. A settings change starts a fresh session. `src/grading/projection.ts` maps positions across marks and blocks, reusing unchanged text during ordinary typing. The editor shows local grades while sandbox rules finish and drops results for stale revisions.
- The same worker extracts prose from JSON and YAML values and loads the YAML parser on demand. The editor caches source ranges for unchanged blocks across edits. To bound work on large imports, it checks up to 256 structured blocks, with limits of 262,144 UTF-16 units per block and 524,288 total. Other prose remains eligible.
- Language-tagged Markdown fences load Shiki in a separate worker after the editor mounts. It loads grammars on demand and returns colors for both themes. ProseMirror decorations keep those colors out of the saved document, clipboard and Markdown export. Untagged, unsupported and oversized blocks stay editable as plain code.
- The first source request loads the editable source for the editor and its grading integration. Customize plugins and scoring in `src/grading/analyze.ts`. The preview and its worker use the same public `gt-grader` and `gt-grader/plugins` imports as the default editor. Import `Issue` from `gt-grader/plugins` to type local plugin findings and `ReadabilityResult` from `gt-grader` to type the completed result. The first preview loads Sucrase in parallel with the prebuilt sandbox libraries. Only the frame loads React, ProseMirror and the icons the default editor uses. Later previews reuse compiled code for unchanged files. The compiled result is cached locally for the next visit. User edits never modify the checkout.
- Existing custom editors keep running their saved builds. A new preview uses the packaged grader and omits the old embedded grader source. If you previously edited that file, recreate those changes as plugins or scoring functions before keeping the preview. The saved build stays untouched until you choose to replace or reset it.
- The host keeps the document library, persistence and recovery controls. Custom editor code must preserve the `PageProps` contract and save documents compatible with the host schema. It runs in a sandboxed iframe with a private message port. Only keep code you trust. A kept editor can see and edit the document you open. A broken variant can still hang a tab.
- An explicit file name lives in `doc.title`. When it is blank, the workspace derives the name from `doc.content`. All visible text, including optional Title blocks, lives in `doc.content`. When gt.page opens an older draft, snapshot or backup, it preserves the original title as an editable block. Saved editors that require the old format are skipped. Their code is still available to the source reader.
- `src/library/storage.ts` defines the document store interface. This version uses IndexedDB. Writing preferences and the custom build live in local storage. Storage is specific to a browser profile and origin. Avoid editing the same draft in multiple tabs. Clearing site data erases local work. Back up important drafts. Cloud collaboration and GT version control are future work.
- Katagami Text, Text Italic and Mono are served from [public/fonts](public/fonts) with the [SIL Open Font License](public/fonts/Katagami-OFL.txt). The page preloads regular Text. Vite serves the versioned WOFF2 files with a one-year immutable cache and allows the sandboxed editor to load them. If you replace a font, give it a new filename and update the CSS and any preload.
- The sample illustration is generated by `node scripts/landscape.mjs`.

## Interface language

gt.page ships only `en-US`. [General Translation](https://generaltranslation.com/en-US/docs/cli/v12/reference/formats/ts-js-files) reads the four `src/*/messages.en-US.ts` catalogs. Edit the text there and preserve keys and named placeholders such as `{title}`. The workspace and sandbox import the catalogs locally and share formatting helpers in [locale.ts](src/editor/locale.ts). Drafts and custom code stay outside the catalogs.

[gt.config.json](gt.config.json) sets the source locale to `en-US` and leaves the list of translation targets empty. Run `pnpm check:i18n` to verify which files the GT CLI finds without credentials or uploads. Adding a language later also requires loading its catalogs in the app and sandbox.

### Writing error messages

Use [GT’s five-part checklist](https://github.com/generaltranslation/gt/pull/1412). Name the failed action in `whatHappened`. Explain `why` only when the cause is known. Add `reassurance` when you can say what is still safe. Give a concrete `fix`, a `wayOut` if the reader can continue another way, or both.

Keep each field a complete sentence in a plain `*Errors` group in the feature’s `messages.en-US.ts`. For example, when a save fails because storage is full and the draft is still open, you can write

```ts
export const draftErrors = {
  quota: {
    whatHappened: 'Your draft didn’t save.',
    why: 'Browser storage is full.',
    reassurance: 'Your edits are still in this tab.',
    fix: 'Free up space before making more edits.',
    wayOut: 'Download a copy before closing this tab.',
  },
} as const satisfies ErrorCatalog;
```

Use `formatErrors` in the feature’s `errors.ts` to assemble the sentences. Fill named placeholders once with `formatMessage`. Throw a `UserError` for messages intended for the reader. When catching an unknown exception, use `userMessage(error, fallback)` with a catalog fallback for that action. Browser and provider exceptions can contain private data.

Run `pnpm check:errors` in `apps/page` for a focused check. It runs during lint and flags missing fields, common vague phrases and inline error strings. Review the copy against the actual failure path, especially claims about saved work and actions the reader can take.

## Checks

Run `pnpm check` at the workspace root for both projects. CI also checks the packed grader. To run individual app checks after building the grader, use these commands from `apps/page`.

```sh
pnpm lint
pnpm check:i18n
pnpm typecheck
pnpm test
pnpm build
pnpm preview
```

The baseline comes from [generaltranslation/gt at 035431b3](https://github.com/generaltranslation/gt/tree/035431b38928eaa60a488602e414067fa43cb533). This app uses the same versions of Oxlint, its type-aware engine and Oxfmt, with browser and React rules for the app. Lint also checks module boundaries, icon imports, [default dialog actions](tests/dialogs.test.ts), [picker selection and shared motion](src/editor/surfaces.css), and formatting. Use `pnpm lint:fix` to apply safe fixes or `pnpm format:fix` for formatting alone. See [AGENTS.md](AGENTS.md) for module ownership and the [UI skill](.agents/skills/gt-page-ui/SKILL.md) for icons, dropdowns and sidebars.

The production preview runs on [port 9464](http://localhost:9464/) with separate browser storage. The dev and build scripts generate `public/vendor.js` locally. Restart the server after adding imports for new sandbox icons.
