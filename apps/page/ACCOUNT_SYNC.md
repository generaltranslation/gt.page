# Optional account sync

This is a contract for a future feature. The editor currently runs without a gt.page account. Opening a URL, saving locally, [committing to GitHub](GITHUB.md) and [editing a Google Doc](GOOGLE.md) must continue to work with account sync disabled.

Implement [`AccountSyncBackend`](src/library/accountSync.ts) in a host adapter. A deployment can offer **Sign in with General Translation** through its existing accounts service, use a self-hosted backend, offer several choices or configure none. The contract specifies behavior and TypeScript values. Each adapter chooses its own login protocol, transport and storage.

## Account boundary

- Register adapters and their trusted origins in deployment configuration. A document URL, editor customization or imported file cannot select a backend. With no selection, make no account requests.
- Give each installation a stable backend ID and display label. After the user chooses a backend, call `signIn` interactively. On return visits, `restore` checks the session silently. It returns `null` when signed out and rejects on failure.
- Scope caches, pending changes, cursors and consent to the backend ID and stable account ID. A backend may support multiple login identities for one account. Require proof of control before linking identities. Display names and email addresses can change.
- The server authenticates every request and derives the account from the session. Reject operations from a stale session after a device switches accounts. On `signOut`, invalidate this device's session, stop background work and clear its credentials. Keep unsent changes isolated for the returning account. Preserve independent local drafts and connections.

## Sharing one connection

1. Offer **Enable sync** separately for each connection. Signing in alone uploads nothing. Show which backend will handle the user's provider data. Only offer providers listed in `session.providers`.
2. Call `authorize(provider, null, access, signal)` to start a fresh provider grant on the selected backend. Never upload a local access token or personal access token. Confirm the returned provider identity before switching the document to that connection. Keep the original usable if consent fails. Show the granted access with each connection. Ask again before expanding a public GitHub connection to private repositories.
3. On another device, `connections` returns the account's current list. Each connection ID identifies one grant, so two GitHub accounts can coexist. Use `client(connection)` to bind operations to the selected ID. Resolve ownership, provider, status and permissions on the server for every operation. Never substitute another account after a failure.
4. If access expires permanently, return `reauthorize`. Reconnect with the existing ID and require the same provider subject. A different identity needs a new connection. Removing a device's selection is local. Explicit `revoke` disables that connection across the account, revokes the grant where supported and deletes stored credentials. Repeating a revocation is safe.

Keep refresh tokens and app secrets on the server, encrypted at rest and excluded from logs, sync records and editor frames. Follow [OAuth security best practices](https://www.rfc-editor.org/rfc/rfc9700) for callback validation, request binding and token handling. Expose only the typed provider operations. Reject arbitrary destinations, headers and unsupported write operations.

**GitHub.** Supply `read` for authenticated Markdown and MDX files, plus the [registry adapter's](src/library/githubIntegration.ts) `target` and `save` operations. Reads can use branches, tags and commit IDs. Resolve a validated file URL to an exact repository, branch, path, blob SHA and text. Accept an explicit reviewed commit against that target and return the commit URL. Preserve the SHA check and surface conflicts. Use `public_repo` for public access and `repo` only for explicit private access. Bind the requested scope to the authorization attempt and verify the grant before issuing a client. Serialize [OAuth token refresh](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#refreshing-an-access-token-with-a-refresh-token) per grant and store the replacement tokens together. The local flow discards refresh tokens.

**Google Docs.** Use `drive.file` access. Provide file selection and the document and comment methods consumed by [GoogleSession](src/library/googleSession.ts) and [GoogleThreads](src/library/googleThreads.ts). Validate each batch operation server-side. Preserve revision checks, permission errors and the [`drive.file` scope](https://developers.google.com/workspace/drive/api/guides/api-specific-auth). Request [offline access](https://developers.google.com/identity/protocols/oauth2/web-server#offline) when enabling persistent access.

The user may need to select the file again for a different OAuth app. Run [Picker](https://developers.google.com/workspace/drive/picker/reference/picker.pickerbuilder.setoauthtoken) on the trusted backend origin with a short-lived access token. Bind the result to the requesting session and connection, verify the sender and return only the file ID or cancellation.

## Syncing workspace data

Let users separately opt in to drafts, folder layout, preferences, custom rules and editor source. A draft can include its GitHub URL and exact comparison text. Explain this before upload. Require explicit inclusion of private drafts even when the GitHub connection itself is synced. Include only selected draft IDs in library records. Keep live Google Docs, pending provider writes, local version history, compiled builds and credentials outside this stream. A workspace sync never triggers a provider write. Pausing sync leaves the account copy intact. Deleting an account copy requires an explicit deletion record.

| Operation              | Required behavior                                                                                                                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pull(null, signal)`   | Start a consistent, paginated snapshot. Include deletion records with their revisions. Changes made during paging must remain available after the snapshot.                                                                                       |
| `pull(cursor, signal)` | Return changes in server order since this account's cursor. Persist changes and the next cursor together. Drain pages while `hasMore` is true. On `cursor-expired`, start a fresh snapshot and reconcile pending edits.                           |
| `push(write, signal)`  | Atomically compare the key's revision, apply the change, issue an opaque revision and append it to the change stream. A null base revision creates a key only if it never existed. A null value deletes and retains a revision.                   |
| Retry                  | Deduplicate by account and mutation ID. Return the original outcome for identical retries. Reject ID reuse with different input. An abort or lost response can happen after acceptance. Retry pending workspace writes with the same ID.          |
| Conflict               | Return `applied: false` and the current record, or `null` for an unknown key. Keep the local edit. Offer a separate copy or a reviewed merge using the current revision and a new mutation ID. Avoid using client timestamps to settle conflicts. |

Validate records at both boundaries. Rebuild approved fields, check the document schema and format version, and resolve folder references after loading the drafts. Treat synced editor and rule source as untrusted. Require review before enabling it in the existing sandbox.

Map failures to `AccountSyncError`. Pause on lost authorization. Surface permission, validation and quota errors without discarding work. Back off on temporary failures and honor `retryAfterMs`. Keep provider-specific error semantics for live sessions. If a provider write has an uncertain outcome, reread the original before another attempt.

## Adapter acceptance checks

- With no backend selected, open and save a local draft, connect to Google and commit a GitHub change without any account service requests.
- Enable sync for one of two connections to the same provider. Only that one appears on a second device. Revoke it there and verify the first device loses access through the backend.
- Edit the same draft offline on two devices. Confirm both edits survive a conflict, a retried write creates one revision, and a stale write cannot undo a deletion.
- Switch accounts while a request is in flight. Verify late responses and queued writes stay isolated, including when two installations issue the same account ID.
