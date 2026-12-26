# gt.page

A browser-based word processor with live readability feedback and an editable TypeScript codebase.

## Run it

Use Node 26.15.1 and pnpm 12.29.0. Run these commands from the [workspace root](../..).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [gt.page locally](http://127.0.0.1:3010/). The root command builds [gt-grader](../../packages/grader) and starts the editor. Restart it after changing grader sources. Paths below are relative to `apps/page`.

## Try it

- Paste a public GitHub Markdown file URL into the editor, or append it to `/gh/` in the address bar. Try `http://127.0.0.1:3010/gh/https://github.com/facebook/react/blob/main/README.md`. Reopening the same link resumes the local draft. **View on GitHub** opens the original file.
- Paste raw Markdown into a local draft or choose **Import document** from the document menu to open a `.md`, `.markdown` or `.mdx` file. The **MDX** label appears beside the document name. Edit the text, then choose **Copy as MDX**, **Download MDX** or **Download Markdown** from the same menu. See [Edit Markdown from GitHub](../docs/content/page/documents.md#edit-markdown-from-github).
- Choose **Connect Google Docs** in the Library, sign in with Google and pick a document from Drive. You can edit the same paragraph as another writer. Supported edits save automatically to the original. Wait for **Saved to Google** before closing the browser tab. Local documents still save automatically on this device. The app owner [configures Google access once](GOOGLE.md).
- Choose **Connect ChatGPT** in the Library. Add a request in the desktop app and send it. Keep the original gt.page tab open.
- Drag a row in **Documents** to reorder it. On touchscreens, drag the grip beside the name. With a document button focused, press Alt (Option on Mac) and ↑ or ↓ to move it. The browser remembers your order.
- Start typing on the blank page or click **New document**. To make a title, select text in a paragraph or place the caret on an empty line, then choose **Normal text → Title**. Press Enter at the end of a title to continue in normal text.
- Select text or place the caret where you want to type. Click **Font size** beside the text style to choose a preset or type a point size and press Enter. Use **−** or **+** to change each size by one point. For the keyboard shortcuts, hold ⌘ + Shift (Ctrl + Shift on Windows and Linux) and press comma to shrink or period to enlarge.
- A local file takes its name from a Title block or the opening words as you type. To set a fixed name, click the file name and choose **Rename**. Clear the name to resume automatic naming.
- Drag the inside edge of **Library** to resize it. The browser remembers the width. Double-click the edge to restore its automatic width. With the divider focused, use the arrow keys to resize or Enter to reset.
- Open **The shape of language**. Click a highlight to see its writing suggestion beside the text. Nearby suggestions stack in document order. On small screens the cards appear below the document. Choose the readability indicator at the top right, then **Manage rules** to change the reading target or toggle checks.
- Right-click a word, selection, link, image or writing highlight for editing actions. Press Shift+F10 to open the menu from the keyboard. Hold Shift while right-clicking for the browser’s own menu, including spelling suggestions.
- Use the arrow keys to move through menus and saved versions. In a dialog, Enter runs the primary action, including **Delete**. Tab to choose a different action or press Escape to cancel.
- Use **Version history** to save up to 25 manual snapshots per document. Restoring a snapshot first saves your current draft.
- Ask ChatGPT to preview a change, refine it and say “keep it” or “discard it.” The preview also includes **Keep changes** and **Discard**. A saved build applies to local documents you open in this browser. Google documents use the built-in editor.

## Change the editor through chat

In the [local editor](http://127.0.0.1:3010/), click **Connect ChatGPT** in the left sidebar. Approve opening the desktop app if prompted. Check the draft, append a request and send it. For example, try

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

Rule source and metadata live in IndexedDB in the editor’s browser profile. Previews stay in memory. ChatGPT sees the prompt, code and examples used in chat. The rule tools have no operation for reading the open document. Typing runs checks locally without calling a model. Clearing site data removes saved rules.

The first test or active custom check loads Sucrase and QuickJS WebAssembly in a separate worker. Each evaluation has its own runtime with a 16 MiB heap limit, a 150 ms execution budget and a worker timeout. Detectors get plain text with line breaks between blocks. They have no browser, storage or network APIs. The editor accepts up to 20 rules, 16,384 UTF-16 units of source per rule, and 500 nonempty, single-line matches per rule. Custom checks skip documents over one million UTF-16 units and limit combined highlights to 1,000 matches and one million units. Failed checks are identified in **Manage rules**.

### Controls, storage and recovery

WebMCP and the authenticated local MCP route share the tools in [toolDefinitions.ts](src/remix/toolDefinitions.ts). Use `get_editor_state` and `read_editor_source` to inspect virtual editor files. `preview_editor_changes` accepts exact replacements or complete files and runs a trial on sample text. A later edit builds on that trial. `save_editor_preview` requires its exact ready revision ID. `discard_editor_preview` drops it. `undo_editor_change` restores the previous saved build once in the same tab, including after reload. The file menu also offers **Undo editor change** and **Restore default editor** when available. [Safe mode](http://127.0.0.1:3010/?safe=1) skips saved code, including custom rules, and disables ChatGPT tools.

The tools expose virtual source, status and compiler feedback. They have no document, disk or credential tools. Your AI service can receive prompts, requested source and other browser context it can see. Keep secrets out of source. Only save code you trust because a saved editor can read and change local documents. When paired, compilation, draft storage and the saved editor stay in the original browser.

## Architecture

- TanStack Start serves the header, library controls and default formatting toolbar in the initial HTML. These controls stay inert while the browser opens IndexedDB. Saved custom editors supply their own toolbar. Document titles, content, save status and grades come from the browser. React handles the controls and ProseMirror owns the editable DOM.
- The default editor starts without loading the source editor or compiler. A worker runs the `gt-grader` workspace package after edits. `src/grading/document.ts` maps UTF-16 positions across marks and blocks. Late results are discarded.
- The first source request loads the editor, grader integration, and the standalone TypeScript scorer from `gt-grader/grade.ts`. The first preview loads Sucrase in parallel with the sandbox libraries. Later previews reuse compiled code for unchanged files. The sandbox gets prebuilt React, ProseMirror, and the icons the default editor uses. The compiled result is cached locally for the next visit. User edits never modify the checkout.
- The host keeps the document library, persistence and recovery controls. Custom editor code must preserve the `PageProps` contract and save documents compatible with the host schema. It runs in a sandboxed iframe with a private message port. Only keep code you trust. A kept editor can see and edit the document you open. A broken variant can still hang a tab.
- An explicit file name lives in `doc.title`. When it is blank, the workspace derives the name from `doc.content`. All visible text, including optional Title blocks, lives in `doc.content`. When gt.page opens an older draft, snapshot or backup, it preserves the original title as an editable block. Saved editors that require the old format are skipped. Their code is still available to the source reader.
- `src/library/storage.ts` defines the document store interface. This version uses IndexedDB. Writing preferences and the custom build live in local storage. Storage is specific to a browser profile and origin. Avoid editing the same draft in multiple tabs. Clearing site data erases local work. Back up important drafts. Cloud collaboration and GT version control are future work.
- Katagami Text, Text Italic and Mono are served from [public/fonts](public/fonts) with the [SIL Open Font License](public/fonts/Katagami-OFL.txt). The page preloads regular Text. Vite serves the versioned WOFF2 files with a one-year immutable cache and allows the sandboxed editor to load them. If you replace a font, give it a new filename and update the CSS and any preload.
- The sample illustration is generated by `node scripts/landscape.mjs`.

## Interface language

gt.page ships only `en-US`. [General Translation](https://generaltranslation.com/en-US/docs/cli/v12/reference/formats/ts-js-files) reads the four `src/*/messages.en-US.ts` catalogs. Edit the text there and preserve keys and named placeholders such as `{title}`. The workspace and sandbox import the catalogs locally and share formatting helpers in [locale.ts](src/editor/locale.ts). Drafts and custom code stay outside the catalogs.

[gt.config.json](gt.config.json) sets the source locale to `en-US` and leaves the list of translation targets empty. Run `pnpm check:i18n` to verify which files the GT CLI finds without credentials or uploads. Adding a language later also requires loading its catalogs in the app and sandbox.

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

The production preview runs on [port 3011](http://127.0.0.1:3011/) with separate browser storage. The dev and build scripts generate `public/vendor.js` locally. Restart the server after adding imports for new sandbox icons.
