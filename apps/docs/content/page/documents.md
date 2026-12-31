# Managing drafts

Recover a saved document in your Library or go back to an earlier version.

## Find a saved draft

Local drafts save automatically in the browser where you created them. If your Library looks empty, check that you’re on the same device and using the same browser and profile. For a file in Drive, [connect Google Docs](/page/google-docs).

## Organize documents in folders

Choose **New folder** beside **Documents** in the Library. Open a folder’s menu to create a document or a subfolder. You can delete a folder once it’s empty.

Drag a file onto a folder or choose **Move** from the file’s menu. To place it between files in another folder, drop it where the blue line appears. Drag left until the parent folder highlights to move up a level. To return a file to the top level, drop it on **Documents** or just below the last row.

**MD**, **MDX** and **TXT** identify imported files. A Markdown file shows **MDX** while it contains a component. The GitHub icon marks drafts linked to a repository. An open Google Doc shows the Google Docs icon with its tabs underneath. Folders and file order stay in this browser.

## Add or edit a link

Select text and paste a URL to turn the words into a link. You can also press **⌘K** on Mac or **Ctrl+K** on Windows and Linux, enter the text and address, and press **Enter**. When you type a web or email address, **Space** or **Enter** turns it into a link. Undo once to keep the address as plain text.

Click a link to see its destination. Choose the address to open it, or use the buttons to copy, edit or remove the link. With the cursor inside a link, press **Option+Enter** on Mac or **Alt+Enter** on Windows and Linux to open it.

## Open Markdown from a website

Paste a public HTTPS address on its own in a local draft, or put `gt.page/` before it in your address bar. For example, [open the General Translation quickstart](https://gt.page/https://generaltranslation.com/en-US/docs/platform/core/v12/quickstart) to edit the Markdown version of the guide.

Direct links to `.md`, `.mdx` and `.markdown` files open as they are. For a page address, gt.page tries those extensions in order, then asks the site for Markdown at the original address. If the site has no readable Markdown version, a pasted address stays a link.

The file must be public, encoded as UTF-8 and no larger than 2 MB. gt.page leaves out query parameters and fragments when looking for the file. It opens a local draft and leaves the website unchanged. Reopening the link in the same browser returns to your edits.

## Edit Markdown from GitHub

Put `gt.page/` before a public or private GitHub file URL in your address bar. For example, [gt.page/https://github.com/facebook/react/blob/main/README.md](https://gt.page/https://github.com/facebook/react/blob/main/README.md) opens React’s README.

You can also paste the GitHub URL by itself into the editor. Both the file page and the raw file link work for `.md`, `.markdown` and `.mdx` files up to 2 MB.

gt.page opens a separate local draft and leaves your current draft intact. Opening the same link again in this browser returns to your edits. Sharing the address leaves repository permissions unchanged. Your changes stay in your browser. Choose **View on GitHub** in the document menu to see the original.

To insert the URL as plain text, choose **Paste without formatting**. You can also paste raw Markdown directly into a draft. When gt.page recognizes a Markdown heading, list or formatted link, **MDX** appears beside the document name. Undo reverses both the paste and the format change.

You can also open the document menu and choose **Import document** to load a `.md`, `.markdown` or `.mdx` file. Headings, links and lists are editable on the page. Tables and frontmatter stay editable as source.

## Follow links between pages

In a document opened from GitHub or a website, relative links open the linked page in gt.page as its own document. Your current draft stays in the Library, and opening the link again returns to your edits. Links to a heading, such as `#usage`, scroll to it.

For GitHub files, gt.page looks for the page on the same branch. Links can point to a file, such as `../setup.mdx`, or use the path from your published site, such as `/docs/setup`. If the site adds a language or version to its addresses, the link opens the page closest to the current one. Pages your site generates, such as an API reference, have no Markdown file to open.

Relative links need the original address, so they don’t open from pasted text or imported files.

## Edit JSX in MDX

Choose **MDX** in the formatting toolbar to insert a component or a set of tabs. You can also paste JSX, or type `/tabs` or `/jsx` on its own line and press Enter.

- Choose a tab and edit its text or code directly. Double-click a tab name or press F2 to rename it, then press Enter. Use **+** to add a tab.
- Select a tab and open **⋯** to delete it by name or edit the JSX source. You can also focus a tab and press Delete. **Delete tab group** removes all the tabs.
- Edit the text in callouts and cards directly. For a card description stored in a JSX attribute, click the text and press Enter to save. Expand an accordion to edit its answer. Use **⋯ → Rename** to change a title or folder name. Select a filename to open its menu.
- Use the menu in the left margin to edit the source of an entire group, including a file tree or a set of cards. Press Escape inside a component to select it, then Backspace to delete it.
- Cards show the title and description supplied in the document. Custom icon names stay in the JSX source. [Relative links](/page/documents#follow-links-between-pages) open the linked page.
- A video loads from the displayed host when you press Play. External links and playback are disabled in Customize Preview.
- Custom components show their name and attributes. Edit their contents directly or open the JSX source to change their props. If the component gets its content from a website or app, gt.page leaves the tag in place.
- Choose **Edit JSX source** on a block or click an inline component’s name to edit its tags and contents. Choose **MDX → Document source** to edit the whole draft. Apply changes with ⌘ + Enter or Ctrl + Enter. You can undo the change in one step.

gt.page doesn’t run imported code. If a label depends on a JavaScript expression, edit it in source.

## Open a private repository file

Choose **Sign in with GitHub** when prompted. If you already signed in for public repositories, approve private access to continue. GitHub’s `repo` permission covers all public and private repositories you can access, including writes where allowed. To limit access to one repository, choose **Use a token instead**. A fine-grained token with read access to **Contents** is enough to open a file.

Private drafts use the built-in editor. The browser keeps the original text and your edits after you disconnect. Anyone who uses the same browser profile can reopen the draft. Delete it from the Library to remove the local draft and its saved versions. The address includes the repository name and file path, so share it carefully.

## Commit changes to GitHub

1. Open a file from a GitHub branch you can write to. Edit the draft and choose **Commit** in the top bar.
2. If prompted, choose **Sign in with GitHub** to commit as yourself. Public files only request access to public repositories. For access to a single repository, choose **Use a token instead** and then **Create a token on GitHub**. Select the repository, give **Contents** read and write access, and paste the fine-grained token in the password field. Some sites offer only the token option.
3. Check the account, repository, branch and file path. Review the highlighted lines or expand **Full file after commit**. Markdown files stay Markdown and MDX files stay MDX.
4. Edit the commit message, choose **Commit changes**, then use **View commit on GitHub** to see the result.

If someone changed the file on GitHub, **Open latest version** saves your edits in a separate local copy before loading the current file. You can then bring your edits across and review them again. Choose **Disconnect** in the commit dialog or reload the page to clear your GitHub sign-in from this tab.

Tag and commit links are read-only. If a branch requires a pull request, or you opened a local file, use **Copy as MDX**, **Download MDX** or **Download Markdown** in the document menu.

## Save and restore a version

1. Open your document and select **Version history** at the top.
2. Choose **Save snapshot** before you make big changes.
3. To go back, find the snapshot by date and preview, then choose **Restore**.

Restoring saves a snapshot of your current draft first. Each document keeps its 25 most recent snapshots.

## Keep a copy

Before switching devices or clearing browser data, copy your text into a file and save it elsewhere. Clearing site data removes local drafts and their snapshots.
