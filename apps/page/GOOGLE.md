# Connect Google Docs to gt.page

In the Library, choose **Connect Google Docs**. Sign in with Google, approve access to the documents you choose and select a file in Google Drive. While the connection is active, the same button opens the picker directly. Local documents work offline.

## Open a link

Prefix a Google Docs URL with the editor origin, as in `gt.page/https://docs.google.com/document/d/DOCUMENT_ID/edit?tab=t.1`. On a self-hosted installation use your own origin. You can also paste a Google Docs link by itself into the built-in editor while working on a local draft. A link pasted inside a live Google Doc stays in the document.

Choose **Connect Google Docs** if prompted. The editor tries to open the requested document and tab directly. If Google has not granted this app access to the file, choose **Choose in Google Drive** and select that same file. **View original** opens the link in Google Docs so you can check the file name. Choosing another file or a link to a deleted tab will never open a different document or tab for editing.

The address follows the selected tab. It includes the document ID and tab ID, so these can appear in browser history and the editor host’s request logs. The link grants no access by itself. Closing the Google Doc restores the previous draft and its address.

## One-time setup for the app owner

Register gt.page once per deployment. Everyone using that deployment signs in with their own Google account. Users never need to create a project or supply API keys. For a hosted deployment, use the site's HTTPS origin in the restrictions below.

1. In the [Google Cloud console](https://console.cloud.google.com/), select a project and enable the **Google Docs API**, **Google Drive API** and **Google Picker API**. Copy the numeric **project number** for `VITE_GOOGLE_APP_ID`.
2. Configure the [Google Auth Platform](https://console.cloud.google.com/auth/overview) branding and audience. For an external app in testing, add the Google accounts you plan to use as test users. Under **Data access**, add only [`https://www.googleapis.com/auth/drive.file`](https://developers.google.com/workspace/docs/api/auth). This grants access to files the user chooses for this app.
3. Under **Clients**, create a [Web application OAuth client](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid). Add each local origin below under **Authorized JavaScript origins**. The popup uses the page origin and needs no redirect URI. Copy the **Client ID** for `VITE_GOOGLE_CLIENT_ID`.
4. Under **APIs & Services → Credentials**, create an API key for `VITE_GOOGLE_API_KEY`. In **Application restrictions → Websites**, allow the five website patterns below. The [Google Picker iframe](https://developers.google.com/workspace/drive/picker/guides/web-picker) uses the last one. Under **API restrictions**, limit the key to the Google Picker API and Google Drive API.

| Use           | Authorized JavaScript origin | API key website             |
| ------------- | ---------------------------- | --------------------------- |
| Development   | `http://localhost:3010`      | `http://localhost:3010/*`   |
| Development   | `http://127.0.0.1:3010`      | `http://127.0.0.1:3010/*`   |
| Preview       | `http://localhost:3011`      | `http://localhost:3011/*`   |
| Preview       | `http://127.0.0.1:3011`      | `http://127.0.0.1:3011/*`   |
| Google Picker | —                            | `https://docs.google.com/*` |

### Configure the build

Set the three variables in [.env.example](.env.example) in the deployment's build environment. For local development use `.env.local` and restart `pnpm dev`. Vite embeds these public settings in browser code. Keep OAuth client secrets, access tokens and service account keys out of this file. For production preview, rebuild with `pnpm build` before running `pnpm preview`.

Open [localhost](http://localhost:3010/) or [127.0.0.1](http://127.0.0.1:3010/), connect Google from the Library, allow the sign-in popup and choose a Google Doc in the picker. Each origin has its own local documents and sign-in session. If Google reports an origin mismatch, check the exact browser address, including the port. If the picker rejects the key, confirm the project number, client and key belong to the same project and the website restrictions include the iframe origin.

## Read and edit

Choose a document tab in the Library to read it alongside the outline and Writing panel. The built-in editor handles Google files even if you have a custom editor for local drafts.

While the page is visible, gt.page checks for changes about every 350–450 ms. It spaces out background checks as reads accumulate so that two windows can share the same account. For three seconds after opening a small document or receiving an edit, it reads the document directly. For larger or idle documents, it checks the revision ID first. If an update takes two reads, gt.page waits at least 500 ms between the start of those checks to leave room in the [Docs read quota](https://developers.google.com/workspace/docs/api/limits). Drive supplies permissions and file versions. Viewers without a revision ID rely on Drive updates and periodic document reads. Large documents, network delays, Google’s own save timing and rate limits can slow updates. Hidden tabs pause checks and resume when visible.

The document menu lets you refresh manually or toggle **Highlight incoming edits**. New text gets a brief green highlight. Green underlines and red strikeouts show suggested insertions and deletions.

With edit access, gt.page saves automatically to the original. A pause of about 300 ms starts a save. During continuous typing, gt.page sends a batch about once every 1.1 seconds when the connection allows, within the [Docs write quota](https://developers.google.com/workspace/docs/api/limits). You can keep typing or undo while **Saving…** is visible. Switching documents or document tabs waits for pending edits. ⌘S or Ctrl+S also requests an immediate save.

The editor saves text, common formatting, headings, links, simple lists and text in ordinary table cells. It protects paragraphs with suggestions, comment anchors, embedded objects or ambiguous offsets. Changing those paragraphs, inserting images or altering a table’s structure can prevent a save. Undo the unsupported edit to continue. Headers, footers and footnotes appear as read-only text. Page layout, drawings, equations and smart chips can look different or appear as labels. Suggestions are for review only.

Two writers can edit the same paragraph. gt.page brings incoming changes into the text as you type. It keeps simultaneous insertions together and tracks which characters each writer deleted or formatted. When two people replace the same word, Google can keep both replacements side by side. Review the combined wording in that case.

If the document structure changes, a protected range moves or gt.page cannot tell whether Google applied a write, it can pause syncing and keep your draft in memory. Use **Make a local copy** to keep the current tab in this browser, or **Discard edits** to return to Google’s version. A copy includes the body and uses labels for images and other objects. It omits threads, page details and the connection to Google. The copy option depends on your Drive permissions. Wait for **Saved to Google** or make a local copy before closing the browser tab. A reload loses unsaved edits.

## Comments

Open **Comments** to see threads and replies. The count shows open threads. Click a highlighted passage to jump to its thread, or click a quote in the panel to find its text. Comments update while the document is visible, about every 650 ms with the panel open and every 1.5 seconds when closed.

Select text and choose **Add comment** or press ⌘ + Option + M on Mac or Ctrl + Alt + M on Windows or Linux. For a document-wide comment, leave the selection empty. Use **Comment** or ⌘/Ctrl + Enter to post to Google immediately. You can reply, resolve or reopen threads, and edit or delete your own posts. Close the sidebar to keep a draft in memory for this file. Escape in the comment box cancels the draft.

For a [native inline comment](https://developers.google.com/workspace/docs/api/how-tos/suggestions), wait for **Saved to Google** before selecting newly typed text. gt.page uses the exact selection and the revision it came from. If the selection cannot be mapped safely, or Google supplies no revision, the composer shows that it will post a [file comment](https://developers.google.com/workspace/drive/api/guides/manage-comments) with a quote. gt.page highlights a quote without a native range only if it has one exact match across all tabs. Google Docs lists file comments in its comment history.

## Access and updates

The browser obtains a [short-lived access token](https://developers.google.com/identity/oauth2/web/guides/use-token-model) and sends requests directly to Google. The token stays in memory. Reloading the page or reaching the token's expiry requires reconnecting. Disconnect clears it and asks Google to revoke the app's access. You can also remove the connection in [your Google account](https://myaccount.google.com/connections).

For text and formatting, gt.page sends Google the [target revision](https://developers.google.com/workspace/docs/api/reference/rest/v1/documents/batchUpdate#writecontrol) the writer edited. Google can apply the change alongside concurrent edits. If the revision expires, gt.page reads a fresh snapshot and recalculates outstanding changes where possible. Changes to document structure and inline comment anchors require an exact revision. If a connection drops during a save, gt.page reads the latest version before retrying. Reconnect when prompted to let syncing resume.

For a first test, choose a disposable document you own. Edit a short paragraph in gt.page, wait for **Saved to Google** and verify the text in Google Docs. Then type in the same paragraph in both apps. Check that both changes appear, then undo your own typing in gt.page and verify the other edit remains.
