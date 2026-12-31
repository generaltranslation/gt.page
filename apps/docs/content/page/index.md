# GT Page Quickstart

Write offline in the desktop app, review a suggestion and reopen your saved draft.

## Open GT Page

In the [web editor](https://gt.page), the download button at the top of the Library adapts to macOS, Windows or Linux. To choose a different computer or Linux package, open [all downloads](https://gt.page/downloads).

- **macOS** — Open the disk image, drag the **GT Page** icon to Applications and eject the disk image. Open **GT Page** from Applications.
- **Windows** — Run the installer and choose **Install**, then **Finish**. You can reopen GT Page from the Start menu.
- **Linux** — Open the Debian package in your software installer, or save the AppImage in a folder where you’ll keep it. Allow it to run as a program in its file properties, then open it. You can add a shortcut to your applications menu on first launch.

GT Page checks for updates in the background. You can also choose **Settings → Check for updates**. Choose **Download update** to keep writing while the new version downloads. Once your work is saved, choose **Restart to update**.

To run the desktop app from source, use Node.js 26.15.1 and pnpm 12.29.0 in the root of the [GT Page repository](https://github.com/generaltranslation/gt.page).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Use `pnpm start` to reopen that build. To make a standalone app for your computer, run `pnpm package:desktop`.

You can also [write in your browser](https://gt.page). Both versions use the same editor and run `gt-grader` on your device. You can open public Markdown from [GitHub](/page/documents#edit-markdown-from-github) or [other websites](/page/documents#open-markdown-from-a-website) in either version without signing in.

Connect [Google Docs](/page/google-docs) in either app to work directly in Drive. On desktop you can also [connect GitHub](/page/documents#edit-markdown-from-github) to edit private files and commit changes, [check passages with Pangram](/page/writing#check-with-pangram) or [review suggested fixes with ChatGPT](/page/writing#suggested-fixes-with-chatgpt).

## Create your first draft

1. Choose **New document** in the Library.
2. Type a few sentences or paste a draft. The file name follows your opening words, and your changes save automatically on this device.
3. To set a fixed name, select the file name at the top, choose **Rename**, enter a name and press **Enter**. Clear the name to resume automatic naming.

To add a title on the page, select the first paragraph and choose **Normal text → Title** in the toolbar. Automatic naming uses this title in place of the opening words.

## Review a suggestion

Type “The letter was written by Sam.” Click the blue highlight on **was written** to see the passive voice suggestion. Rewrite the sentence as “Sam wrote the letter.” The highlight disappears.

Open the grade at the top right to see all [writing suggestions](/page/writing).

## Reopen your draft

Open the Library where you created the draft and select its name. The desktop app and each browser profile have separate libraries. To move a draft between them, [save a copy and import it](/page/documents#keep-a-copy).
