# Connect GitHub to GT Page

Use the desktop app to work across a repository, save writing to a GitHub branch or edit an existing pull request. For private writing, choose a private repository. Anyone can read files pushed to a public repository, even on a new branch.

## Connect on desktop

Choose **Connect GitHub** in the Library. GT Page opens [GitHub’s device page](https://github.com/login/device) in your default browser. Sign in, enter the short code shown below the GT Page toolbar and approve the connection. Use the copy button beside the code to copy it. You can keep writing while you sign in. No terminal or GitHub CLI is required.

After sign-in, GT Page opens the repository picker. To manage the connection later, choose **GitHub Settings** in the Library.

If a repository is missing, choose **Choose repositories on GitHub** to [install GT Page](https://github.com/apps/gt-page/installations/new) or update its access. Your organization may require an owner’s approval. GT Page refreshes the list when you return. Public file links still open without signing in.

## Import a repository as a workspace

Choose **Import repository** in the repository picker or **GitHub Settings → Import repository** in the Library to work on several pages together. Select the repository or choose **Enter repository or PR URL** and enter `owner/repository`. Confirm the import to open the workspace.

The sidebar keeps the repository’s folders and lists its `.md`, `.markdown` and `.mdx` files. Use **Search files** to find a filename or path, such as `docs/setup`. GT Page fetches the contents of a file when you open it. Use **Refresh file list** to pick up changes to the list on GitHub.

GT Page reads from the default branch and creates a separate writing branch on your first push. Importing leaves GitHub unchanged. Edits save locally and pushes are manual. Choose **Back to Library** to work on other drafts and **GitHub Settings → Open workspace** to return.

Choose **Switch repository** to work on another project. Repositories you’ve already imported show **Resume workspace**. Select one to continue on the same writing branch.

If you’ve enabled [automatic fixes with ChatGPT](README.md#suggested-fixes-with-chatgpt), they also apply to private GitHub files. Choose **ChatGPT Settings** in the Library and pause automatic fixes before opening a file if you want to keep its text out of those requests.

### Create a pull request

1. Choose **Create pull request**. Review the changes across files and check the destination repository and branch.
2. Enter a title and an optional description. Leave **Create as draft** checked if you’re still working on the changes.
3. Choose **Push and create**. GT Page pushes the changes to your writing branch in the same repository and opens a pull request against its default branch. A pull request includes any earlier commits on the writing branch. Use **Review and push** to update the open pull request with later edits.

You need permission to push to the repository and create pull requests there. GT Page doesn’t create a fork. Pushing or opening a pull request can start repository checks, even for a draft. If the push succeeds but opening the pull request fails, retry in the same dialog to reuse the commit.

After publishing, choose **New workspace** in the sidebar to start a separate change from the repository’s default branch. The earlier drafts stay in the Library.

## Choose a branch or an existing pull request

In **Open from GitHub**, select a repository and click **Choose repository**. In **Repository settings**, pick a target and choose **Save settings**. If a repository isn’t listed, choose **Enter repository or PR URL**. You can paste a pull request URL there to open it directly in manual mode.

| Target                 | Where edits go                                                                                                                                                    | Default schedule |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| **New writing branch** | The first push creates a branch from the default branch, such as `alex/gt-page/b95c3e01a62f`. All files you open or create for this target share the same branch. | Every 5 minutes  |
| **Existing branch**    | Enter the branch name or choose **Browse branches**. Pushes go directly to that branch.                                                                           | Manual           |
| **Pull request**       | Enter the number, such as `#42`, or paste the URL of an open pull request in this repository. A push updates its source branch, which may be in a fork.           | Always manual    |

For a branch, choose **Manually** or a push every 1, 5 or 15 minutes. GT Page saves drafts locally as you type. While connected, it groups edits to files for the active target into one commit at each scheduled push. Unchanged files and ordinary local drafts stay out of the commit. A push can start repository checks.

## Write and push

1. Choose **GitHub Settings → Open from GitHub**, select a file and choose **Open file**. To start a new file, choose **New GitHub file** and enter a path such as `chapters/intro.md`. To include a local draft, open its document menu and choose **Save a copy to GitHub**. Keep writing in the copy.
2. Edit as many files as you need. To push before the next scheduled save or send edits manually, choose **GitHub Settings → Review and push**. Check the account, repository, branch and changes to every file. Edit the commit message and choose **Push changes**.
3. To pick up your work on another computer, connect GitHub there and select the same repository and **Existing branch**. Open the files you pushed. Drafts still waiting to push and local version history remain on the original computer.

To work on a pull request without triggering checks, select **Pull request** in **Repository settings**. The picker lists only the Markdown and MDX files changed in that pull request, excluding removed files. You can keep editing locally across sessions. Choose **Review and push** when ready. Publishing requires write access to the source branch and follows its branch rules. The pull request stays open.

GT Page checks the files on GitHub before pushing. If someone changed one of them, open that file’s menu and choose **Refresh from GitHub**. **Keep copy and refresh** saves your draft as a separate local copy and loads the latest version. Reapply the edits you want to keep before pushing again.

## Switch targets or disconnect

Open **GitHub Settings → Repository settings** in the Library to change the target, schedule or repository. The desktop app remembers the last target for your GitHub login. Switching targets leaves pending edits with their original target. To resume even before your first push, open a draft’s menu and choose **Switch GitHub target**. This restores its target with manual pushes. Change the schedule in **Repository settings** to resume automatic pushes. Pull request drafts stay separate even when you later select the same branch for automatic pushes.

**GitHub Settings → Disconnect** stops scheduled pushes and removes the access token from GT Page’s memory. Closing the app or disconnecting does not trigger a final push. Drafts and snapshots, including private files, remain in the desktop Library.

## Open a single file by link

Paste a public GitHub file link on its own in a local draft in either app. Public links work without signing in. On desktop you can also paste a private file link after connecting. Pasting a link creates a local draft outside the push schedule. To update that file on desktop, open the document menu and choose **Review and commit**, then **Commit changes**.

GT Page supports UTF-8 `.md`, `.markdown` and `.mdx` files. The limit is 2 MB for public links and 1 MB per file through your account. A push can include up to 50 files totaling 4 MB. The pull request picker supports pull requests with up to 3,000 changed files across all file types.

## Browser sign-in for app owners

Desktop builds use the [GT Page GitHub App](https://github.com/apps/gt-page) by default. To use a separate registration, create a GitHub App and [enable device flow](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app#using-the-device-flow-to-generate-a-user-access-token). Set the repository permission **Contents** to **Read-only** for opening files or **Read and write** for creating branches and pushing edits. Set **Pull requests** to **Read-only** to open existing pull requests or **Read and write** to create them. Install the app on the repositories you want to make available, including any forks that hold source branches. Each user also needs access to those repositories.

Set the app’s public **Client ID** in `GT_PAGE_GITHUB_CLIENT_ID` in `apps/page/.env.local` or the build environment. A shell setting takes priority. From the workspace root, replace the placeholder and run

```sh
GT_PAGE_GITHUB_CLIENT_ID=YOUR_CLIENT_ID pnpm package:desktop
```

Keep client secrets, private keys and tokens out of the build. GT Page holds the device flow access token in memory until you disconnect, reload or quit. Reconnect if the token expires.
