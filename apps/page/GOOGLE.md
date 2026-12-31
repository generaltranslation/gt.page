# Connect Google Docs to GT Page

Choose **Connect Google Docs** in the Library to start Google sign-in. On desktop, GT Page opens the Google account chooser directly in your default browser. Keep GT Page open while you sign in. On the web, Google opens from the editor. Approve access to files you choose or create with GT Page. After signing in, choose **Google Docs Settings** in the Library to work with files in Drive.

- **New Google Doc** creates a native Google document in your Drive. Give it a name and choose **Create**. If the file was created but didn’t open, choose **Open** to retry that same file.
- **Open Google Doc** opens Google’s file picker. Select an existing document to give GT Page access. The desktop picker opens in your default browser.
- **Recent Google Docs** lists up to 20 documents you’ve shared with GT Page, sorted by the last edit in Drive. Select a document and choose **Open**. Search appears for longer lists.
- **Google Docs Settings → Disconnect** removes GT Page’s access to your account.

To rename a document in Drive, open its document menu and choose **Rename**. This requires permission to rename the file.

Google keeps the originals and their sharing settings. Closing a Google document returns you to your last local draft. **New document** continues to create a local draft that works offline.

On desktop, choose **Cancel Google sign-in** in the Library to stop a sign-in. The link works once and expires after three minutes. If the tab never opens, check that your default browser can open local pages and another program isn’t using port 9465. Then choose **Connect Google Docs** again.

## Open a link

Paste a Google Docs link by itself into the built-in editor while working on a local draft. A link pasted inside a live Google Doc stays in the document. On the web you can also prefix a Google Docs URL with the editor origin, as in `gt.page/https://docs.google.com/document/d/DOCUMENT_ID/edit?tab=t.1`. On a self-hosted installation use your own origin.

Choose **Connect Google Docs** if prompted. The editor tries to open the requested document and tab directly. If Google has not granted this app access to the file, choose **Choose in Google Drive** and select that same file. The picker lists only that file. If the list is empty, choose **Google Docs Settings → Disconnect** in the Library and connect an account that has access. **View in Google Docs** opens the link so you can check the file name. Choosing another file or a link to a deleted tab will never open a different document or tab for editing.

On the web, the address follows the selected tab. It includes the document ID and tab ID, so these can appear in browser history and the editor host’s request logs. The link grants no access by itself. Closing the Google Doc restores the previous draft.

## One-time setup for the app owner

Register GT Page once per build or deployment. Everyone using that build signs in with their own Google account. For a hosted deployment, use the site's HTTPS origin in the restrictions below.

For the public app, use **GT Page** as the name, [GT Page connections](https://gt.page/connections) as the homepage and the [Privacy Policy](https://gt.page/legal/privacy) and [Terms of Service](https://gt.page/legal/terms) for the corresponding links in [OAuth branding](https://support.google.com/cloud/answer/15549049). The web build renders the [GT logo](https://gt.page/oauth/logo.png) from the same artwork as the editor. Confirm that all links work without signing in and that a project owner or editor has verified `gt.page` in Search Console. For an external production app, choose **Verify Branding**, then **Publish branding** after approval. If you host your own build, publish policies for your service on your domain and use those links instead.

1. In the [Google Cloud console](https://console.cloud.google.com/), select a project and enable the **Google Docs API**, **Google Drive API** and **Google Picker API**. Copy the numeric **project number** for `VITE_GOOGLE_APP_ID`.
2. Configure the [Google Auth Platform](https://console.cloud.google.com/auth/overview) branding and audience. For an external app in testing, add the Google accounts you plan to use as test users. Under **Data access**, add only [`https://www.googleapis.com/auth/drive.file`](https://developers.google.com/workspace/docs/api/auth). This grants access to files the user chooses for this app.
3. Under **Clients**, create a [Web application OAuth client](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid). Add each local origin below under **Authorized JavaScript origins**. The popup uses the page origin and needs no redirect URI. Copy the **Client ID** for `VITE_GOOGLE_CLIENT_ID`.
4. Desktop builds use GT Page’s public Desktop client ID by default. If you use a different Google project, create a [Desktop app OAuth client](https://developers.google.com/identity/protocols/oauth2/native-app) in the same project. Set `VITE_GOOGLE_DESKTOP_CLIENT_ID` to its public client ID. GT Page opens Google directly with PKCE and receives the result at `http://127.0.0.1:9465/google/callback`. A custom project with only a web client starts sign-in from a local browser page. If the browser blocks it, choose **Sign in with Google** there. The Picker key and project number are required to open the file picker.
5. Under **APIs & Services → Credentials**, create an API key for `VITE_GOOGLE_API_KEY`. In **Application restrictions → Websites**, allow the relevant website patterns below. Include the last one for the [Google Picker iframe](https://developers.google.com/workspace/drive/picker/guides/web-picker). Under **API restrictions**, limit the key to the Google Picker API and Google Drive API.

| Use             | Authorized JavaScript origin | API key website             |
| --------------- | ---------------------------- | --------------------------- |
| Desktop         | `http://127.0.0.1:9465`      | `http://127.0.0.1:9465/*`   |
| Web development | `http://localhost:9463`      | `http://localhost:9463/*`   |
| Web preview     | `http://localhost:9464`      | `http://localhost:9464/*`   |
| Google Picker   | —                            | `https://docs.google.com/*` |

### Configure the build

Set the applicable Google variables from [.env.example](.env.example) in the build environment or in `apps/page/.env.local`. Vite embeds these public settings in both builds. Keep OAuth client secrets, access tokens and service account keys out of this file. From the workspace root, run `pnpm dev` for desktop or `pnpm dev:web` for the development site. Rebuild with `pnpm build:web` before running `pnpm preview`.

Open the app or [development site](http://localhost:9463/), connect Google from the Library, allow the sign-in popup and choose **Google Docs Settings → Open Google Doc**. Each origin has its own local documents and sign-in session. If Google reports an origin mismatch, check the exact browser address, including the port. If the picker rejects the key, confirm the project number, client and key belong to the same project and the website restrictions include the iframe origin.

## Read and edit

Choose a document tab in the Library to read it alongside the outline and Writing panel. The built-in editor handles Google files even if you have a custom editor for local drafts.

While the page is visible, GT Page checks for changes about every 350–450 ms. It spaces out background checks as reads accumulate so that two windows can share the same account. For three seconds after opening a small document or receiving an edit, it reads the document directly. For larger or idle documents, it checks the revision ID first. If an update takes two reads, GT Page waits at least 500 ms between the start of those checks to leave room in the [Docs read quota](https://developers.google.com/workspace/docs/api/limits). Drive supplies permissions and file versions. Viewers without a revision ID rely on Drive updates and periodic document reads. Large documents, network delays, Google’s own save timing and rate limits can slow updates. Hidden tabs pause checks and resume when visible.

The document menu lets you refresh manually or toggle **Highlight incoming edits**. New text gets a brief green highlight. Green underlines and red strikeouts show suggested insertions and deletions.

With edit access, GT Page saves automatically to the original. A pause of about 300 ms starts a save. During continuous typing, GT Page sends a batch about once every 1.1 seconds when the connection allows, within the [Docs write quota](https://developers.google.com/workspace/docs/api/limits). You can keep typing or undo while **Saving…** is visible. Switching documents or document tabs waits for pending edits. ⌘S or Ctrl+S also requests an immediate save.

The editor saves text, common formatting, headings, links, simple lists and text in ordinary table cells. It protects paragraphs with suggestions, comment anchors, embedded objects or ambiguous offsets. Changing those paragraphs, inserting images or altering a table’s structure can prevent a save. Undo the unsupported edit to continue. Headers, footers and footnotes appear as read-only text. Page layout, drawings, equations and smart chips can look different or appear as labels. Suggestions are for review only.

Two writers can edit the same paragraph. GT Page brings incoming changes into the text as you type. It keeps simultaneous insertions together and tracks which characters each writer deleted or formatted. When two people replace the same word, Google can keep both replacements side by side. Review the combined wording in that case.

If the document structure changes, a protected range moves or gt.page cannot tell whether Google applied a write, it can pause syncing and keep your draft in memory. Use **Make a local copy** to keep the current tab on this device, or **Discard edits** to return to Google’s version. A copy includes the body and uses labels for images and other objects. It omits threads, page details and the connection to Google. The copy option depends on your Drive permissions. Wait for **Saved to Google** or make a local copy before closing GT Page. A reload loses unsaved edits.

## Comments

Open **Comments** to see threads and replies. The count shows open threads. Click a highlighted passage to jump to its thread, or click a quote in the panel to find its text. Comments update while the document is visible, about every 650 ms with the panel open and every 1.5 seconds when closed.

Select text and choose **Add comment** or press ⌘ + Option + M on Mac or Ctrl + Alt + M on Windows or Linux. For a document-wide comment, leave the selection empty. Use **Comment** or ⌘/Ctrl + Enter to post to Google immediately. You can reply, resolve or reopen threads, and edit or delete your own posts. Close the sidebar to keep a draft in memory for this file. Escape in the comment box cancels the draft.

For a [native inline comment](https://developers.google.com/workspace/docs/api/how-tos/suggestions), wait for **Saved to Google** before selecting newly typed text. gt.page uses the exact selection and the revision it came from. If the selection cannot be mapped safely, or Google supplies no revision, the composer shows that it will post a [file comment](https://developers.google.com/workspace/drive/api/guides/manage-comments) with a quote. gt.page highlights a quote without a native range only if it has one exact match across all tabs. Google Docs lists file comments in its comment history.

## Access and updates

The browser obtains a [short-lived access token](https://developers.google.com/identity/oauth2/web/guides/use-token-model). On desktop, a browser page on `127.0.0.1` handles authorization and the picker. The one-use URL contains a random invitation in its fragment. The browser removes it from history before loading Google’s scripts. The page returns the encrypted result to the app over loopback. Later picks can reuse the token through another one-use invitation. Keep these links private.

Both editors use the in-memory token to send document requests directly to Google. Reloading GT Page or reaching the token's expiry requires reconnecting. **Disconnect Google Docs** clears it and asks Google to revoke the app's access. You can also remove the connection in [your Google account](https://myaccount.google.com/connections).

For text and formatting, GT Page sends Google the [target revision](https://developers.google.com/workspace/docs/api/reference/rest/v1/documents/batchUpdate#writecontrol) the writer edited. Google can apply the change alongside concurrent edits. If the revision expires, GT Page reads a fresh snapshot and recalculates outstanding changes where possible. Changes to document structure and inline comment anchors require an exact revision. If a connection drops during a save, GT Page reads the latest version before retrying. Reconnect when prompted to let syncing resume.

Run `pnpm build:desktop && node apps/desktop/tests/google.mjs` from the workspace root to test the connection in both editors. This uses mock Google services, disposable builds and hidden windows. No account is required.

For a live test, choose a disposable document you own. Edit a short paragraph in GT Page, wait for **Saved to Google** and verify the text in Google Docs. Then type in the same paragraph in both apps. Check that both changes appear, then undo your own typing in GT Page and verify the other edit remains.
