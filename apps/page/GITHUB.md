# Edit a GitHub file in gt.page

Paste a GitHub Markdown or MDX file link into a local draft, or prefix it with `gt.page/`. For example, `gt.page/https://github.com/OWNER/REPO/blob/main/README.md` works for public and private repositories. Public files open without signing in.

For a private file, choose **Sign in with GitHub** or **Use a token instead**. After authorization, the editor opens the requested file and reuses the connection in this tab. If you already signed in for public repositories, GitHub may ask you to approve broader access. GitHub [returns 404 for private resources](https://docs.github.com/en/rest/using-the-rest-api/troubleshooting-the-rest-api#404-not-found-for-an-existing-resource) when access is missing, so a broken public link can also show this prompt. Check **View on GitHub** if unsure.

To publish, open a file on a branch you can write to. Choose **Commit** and sign in if prompted. Review the account, repository, branch, file, diff and message before choosing **Commit changes**. The [GitHub contents API](https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents) attributes the commit to the signed-in user. Branch rules still apply.

## Set up sign-in for a deployment

The deployment owner registers a [GitHub OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app) once. Writers authorize it with their own GitHub accounts. They do not need a repository installation or a General Translation account.

1. In the GitHub account or organization that should own the integration, go to **Settings → Developer settings → OAuth Apps → New OAuth App**. For a personal account, use the [registration form](https://github.com/settings/applications/new).
2. Use the values below. Leave device flow and wildcard matching off. Keep expiring access tokens enabled if the option appears. Choose **Register application**.
3. Copy the **Client ID** and choose **Generate a new client secret**. Set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in the server’s runtime environment. Restart or redeploy the server. Give all replicas the same values.
4. Visit `/auth/github/config` on that deployment. A response of `{"configured":true}` means the server found both values. Verify the registration by signing in from **Commit** on a public repository you can edit. Cancel the review to test without writing.

| Setting                    | Production                             | Local development                            |
| -------------------------- | -------------------------------------- | -------------------------------------------- |
| Application name           | gt.page                                | gt.page local                                |
| Homepage URL               | `https://gt.page`                      | `http://localhost:9463`                      |
| Authorization callback URL | `https://gt.page/auth/github/callback` | `http://localhost:9463/auth/github/callback` |

Use a separate OAuth App for development to keep production credentials off developer machines. In the workspace, add the two server values to the ignored `apps/page/.env.local` file alongside any existing settings. See [.env.example](.env.example) for the variable names. Restart `pnpm dev` and open the exact origin above. For `pnpm preview`, add `http://localhost:9464/auth/github/callback` to the development app’s callbacks.

Self-hosters can register an OAuth App with their own HTTPS origin and the same callback path. Serve the editor and `/auth/github/*` on the same origin. The server must see the public origin when constructing the callback. Keep the secret out of Git, client bundles and all `VITE_` variables. Exclude callback query strings and sign-in request and response bodies from logs.

## Access and privacy

The same OAuth App supports both access levels. The editor requests [GitHub OAuth scopes](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps) when you choose **Sign in with GitHub**.

- A public draft requests `public_repo` to commit.
- Opening a private file or reconnecting for a private draft requests `repo`. This grants broad access to public and private repositories, including writes, subject to your permissions. Your organization may require approval or SSO.

For one repository, choose **Use a token instead** and create a short-lived [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new). Select only the target repository. Grant **Contents → Read** to open files or **Contents → Read and write** to commit. The token field appears by default on deployments without OAuth credentials. The browser sends the token directly to GitHub.

The [OAuth web flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#web-application-flow) uses state and PKCE. The editor’s own server exchanges the one-use code, verifies the granted scope, returns the access token to the opening tab and discards any refresh token. File operations go directly from the browser to GitHub. The tab keeps the token in memory. **Disconnect** or reload to clear it. Sign in again when it expires. To revoke authorization, visit [GitHub settings](https://github.com/settings/applications).

Drafts, the original text and saved versions stay in this browser profile after disconnecting. Anyone with access to the profile can reopen those local copies. Delete the document from the Library to remove its draft and saved versions. Private GitHub drafts use the built-in editor. Sharing a link never grants repository access. The repository name, branch and path appear in the address, browser history and potentially server logs. Use ordinary GitHub file links and keep credentials out of URLs.
