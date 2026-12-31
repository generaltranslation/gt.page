# Managing drafts

Recover a saved document in your Library or go back to an earlier version.

## Find a saved draft

Local drafts save automatically on your device. If your Library looks empty, check where you created the draft. The desktop app and each browser profile have separate libraries. For a file in Drive, [connect Google Docs](/page/google-docs).

## Organize documents in folders

Choose **New folder** beside **Documents** in the Library. Open a folder’s menu to create a document or a subfolder. You can delete a folder once it’s empty.

Drag a file onto a folder or choose **Move** from the file’s menu. To place it between files in another folder, drop it where the blue line appears. Drag left until the parent folder highlights to move up a level. To return a file to the top level, drop it on **Documents** or just below the last row.

**MD**, **MDX** and **TXT** identify imported files. A Markdown file shows **MDX** while it contains a component. The GitHub icon marks drafts linked to a repository. An open Google Doc shows the Google Docs icon with its tabs underneath. Each Library remembers its own folders and file order.

## Add or edit a link

Select text and paste a URL to turn the words into a link. You can also press **⌘K** on Mac or **Ctrl+K** on Windows and Linux, enter the text and address, and press **Enter**. When you type a web or email address, **Space** or **Enter** turns it into a link. Undo once to keep the address as plain text.

Click a link to see its destination. Choose the address to open it, or use the buttons to copy, edit or remove the link. With the cursor inside a link, press **Option+Enter** on Mac or **Alt+Enter** on Windows and Linux to open it.

## Import a file or paste Markdown

On desktop or web, click the document name and choose **Import document**. Open a `.md`, `.markdown`, `.mdx` or `.txt` file from your device. Headings, links and lists in Markdown are editable on the page. Tables and frontmatter stay editable as source.

You can also paste raw Markdown directly into a draft. When GT Page recognizes a Markdown heading, list or formatted link, **MDX** appears beside the document name. Undo reverses both the paste and the format change.

## Open Markdown from a website

On desktop or web, paste a public HTTPS address on its own in a local draft. To insert the address as plain text, choose **Paste without formatting**.

In a browser, you can also put `gt.page/` before the address. For example, [open the General Translation quickstart](https://gt.page/https://generaltranslation.com/en-US/docs/platform/core/v12/quickstart) to edit the Markdown version of the guide.

Direct links to `.md`, `.mdx` and `.markdown` files open as they are. For a page address, GT Page tries those extensions in order, then asks the site for Markdown at the original address. If the site has no readable Markdown version, a pasted address stays a link.

The file must be public, encoded as UTF-8 and no larger than 2 MB. GT Page leaves out query parameters and fragments when looking for the file. It opens a local draft and leaves the website unchanged. Reopening the link in the same Library returns to your edits.

## Edit Markdown from GitHub

On desktop or web, paste a public GitHub file URL by itself into a local draft. Both the file page and the raw file link work for `.md`, `.markdown` and `.mdx` files up to 2 MB. You don’t need a GitHub account.

In a browser, you can also put `gt.page/` before the file URL. For example, [gt.page/https://github.com/facebook/react/blob/main/README.md](https://gt.page/https://github.com/facebook/react/blob/main/README.md) opens React’s README.

GT Page opens a separate local draft and leaves your current draft intact. Opening the link again in the same Library returns to your edits. Choose **View on GitHub** in the document menu to see the original.

Pasting a file link keeps your edits outside any automatic push schedule. On desktop, connect GitHub to open private links or send changes to the original file. Choose **Review and commit** in the document menu, check the branch and edits, then choose **Commit changes**.

In the browser, use the download button at the top of the Library to get the desktop app for your computer, then connect your account. You can also use **Copy as MDX**, **Download MDX** or **Download Markdown** and update GitHub yourself.

## Import a GitHub repository

On desktop, choose **Connect GitHub** in the Library, then **Import repository**. If you’re already connected, choose **GitHub Settings → Import repository**. Select a repository or choose **Enter repository or PR URL** and enter `owner/repository`. Confirm the import to open the workspace.

Browse the repository’s folders or use **Search files** to find a filename or path. For example, search for `guides/` to find all the pages in a guides folder. GT Page lists Markdown and MDX files and loads their contents as you open them. **Refresh file list** updates the paths from GitHub.

Edit as many pages as you need. GT Page saves your drafts on this device. Choose **Back to Library** to leave the workspace and **GitHub Settings → Open workspace** to return.

Use **Switch repository** to move between projects. Select a repository marked **Resume workspace** to pick up where you left off.

### Send your edits in a pull request

Choose **Create pull request**. Review the changes across files, enter a title and add an optional description. Leave **Create as draft** checked if you’re still working on it.

Choose **Push and create** to send your changes to a writing branch and open a pull request against the repository’s default branch. You need permission to push and create pull requests in that repository. Even a draft can start the repository’s checks.

Choose **Review and push** to update the same pull request. To start a separate change from the default branch, choose **New workspace** in the sidebar.

## Save your writing to a GitHub branch

On desktop, choose **Connect GitHub** in the Library. Enter the code shown below the toolbar on the GitHub page that opens in your browser, then approve the connection. If a repository is missing, select **Choose repositories on GitHub** and grant GT Page access or ask its owner to do so. Select a repository and click **Choose repository**. Use a private repository for private writing.

1. In **Repository settings**, keep **New writing branch** or select **Existing branch**. Choose **Save settings**.
2. Select a Markdown or MDX file up to 1 MB and choose **Open file**. Or choose **New GitHub file** and enter a path such as `chapters/intro.md`. To copy a local draft into the branch, choose **Save a copy to GitHub** in its document menu.
3. Choose **GitHub Settings → Open from GitHub** in the Library to work on more files. By default GT Page pushes your changes together every five minutes. The first push creates a branch such as `alex/gt-page/b95c3e01a62f` from the repository’s default branch.

Existing branches start with manual pushes. In **GitHub Settings → Repository settings**, choose manual pushes or a push every 1, 5 or 15 minutes. To send changes now, choose **GitHub Settings → Review and push**, check the branch and each file, then choose **Push changes**. Switching branches leaves pending edits on your device with their original branch.

If a file changed on GitHub, choose **Refresh from GitHub** in its document menu. Choose **Keep copy and refresh** to save your edits in a separate local copy before loading the latest version.

Choose **GitHub Settings → Disconnect** to stop scheduled pushes and disconnect. Your drafts stay in the Library.

## Edit a GitHub pull request

In **GitHub Settings → Repository settings**, select **Pull request**. Enter the number or paste the URL of an open pull request in the selected repository, then choose **Save settings**. The picker lists the Markdown and MDX files changed in that pull request.

Pull request edits always stay on your device until you push manually. When you’re ready to run the repository’s checks, choose **GitHub Settings → Review and push**. Check the source branch, which may be in a fork, then choose **Push changes**. You need permission to write to that branch.

## Follow links between pages

In a document opened from GitHub or a website, relative links open the linked page in GT Page as its own document. Your current draft stays in the Library, and opening the link again returns to your edits. Links to a heading, such as `#usage`, scroll to it.

For GitHub files, GT Page looks for the page on the same branch. Links can point to a file, such as `../setup.mdx`, or use the path from your published site, such as `/docs/setup`. If the site adds a language or version to its addresses, the link opens the page closest to the current one. Pages your site generates, such as an API reference, have no Markdown file to open.

Relative links need the original address, so they don’t open from pasted text or imported files.

## Edit JSX in MDX

Choose **MDX** in the formatting toolbar to insert a component or a set of tabs. You can also paste JSX, or type `/tabs` or `/jsx` on its own line and press Enter.

- Choose a tab and edit its text or code directly. Double-click a tab name or press F2 to rename it, then press Enter. Use **+** to add a tab.
- Select a tab and open **⋯** to delete it by name or edit the JSX source. You can also focus a tab and press Delete. **Delete tab group** removes all the tabs.
- Edit the text in callouts and cards directly. For a card description stored in a JSX attribute, click the text and press Enter to save. Expand an accordion to edit its answer. Use **⋯ → Rename** to change a title or folder name. Select a filename to open its menu.
- Use the menu in the left margin to edit the source of an entire group, including a file tree or a set of cards. Press Escape inside a component to select it, then Backspace to delete it.
- Cards show the title and description supplied in the document. Custom icon names stay in the JSX source. [Relative links](/page/documents#follow-links-between-pages) open the linked page.
- A video loads from the displayed host when you press Play.
- Custom components show their name and attributes. Edit their contents directly or open the JSX source to change their props. If the component gets its content from a website or app, GT Page leaves the tag in place.
- Choose **Edit JSX source** on a block or click an inline component’s name to edit its tags and contents. Choose **MDX → Document source** to edit the whole draft. Apply changes with ⌘ + Enter or Ctrl + Enter. You can undo the change in one step.

GT Page doesn’t run imported code. If a label depends on a JavaScript expression, edit it in source.

## Save and restore a version

1. Open your document and select **Version history** at the top.
2. Choose **Save snapshot** before you make big changes.
3. To go back, find the snapshot by date and preview, then choose **Restore**.

Restoring saves a snapshot of your current draft first. Each document keeps its 25 most recent snapshots.

## Keep a copy

Before switching devices or clearing app or browser data, open the document menu and choose **Download Markdown** or **Download MDX**. Save the file somewhere safe. In the other Library, choose **Import document** to open the copy.

Only the current draft travels with the file. Clearing local data removes the drafts and snapshots in that Library.
