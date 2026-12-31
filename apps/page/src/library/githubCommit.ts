import { UserError } from '../editor/locale.ts';
import {
  checkedGitHubFile,
  checkGitHubAccess,
  githubFile,
  parseGitHubFile,
  type GitHubFile,
} from './github.ts';
import { maxMarkdownBytes } from './markdownSource.ts';
import {
  githubCommitErrors as errors,
  githubErrors,
  integrationErrors,
} from './errors.ts';
import type { PageDocument } from './storage.ts';

export type GitHubTarget = {
  repo: string;
  branch: string;
  path: string;
  sha: string;
  text: string;
};

const commitRef = /^[a-f0-9]{7,40}$/i;

function isSha(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value);
}

function fields(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new UserError(errors.unavailable);
  return value as Record<string, unknown>;
}

export async function githubApi(
  path: string,
  token: string | undefined,
  signal: AbortSignal,
  { body, object }: { body?: string; object?: boolean } = {}
): Promise<unknown> {
  signal.throwIfAborted();
  if (token !== undefined && !/^[\w.-]+$/.test(token))
    throw new UserError(errors.auth);
  const request = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
  const failed = () => {
    signal.throwIfAborted();
    if (body) throw new UserError(errors.unconfirmed);
    throw new UserError(
      request.aborted ? githubErrors.timeout : errors.unavailable
    );
  };
  const response = await fetch('https://api.github.com' + path, {
    method: body ? 'PUT' : 'GET',
    credentials: 'omit',
    // Public repositories can be renamed. Never redirect a credential.
    redirect: token ? 'error' : 'follow',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal: request,
    headers: {
      ...(token && { Authorization: 'Bearer ' + token }),
      Accept: object
        ? 'application/vnd.github.object+json'
        : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2026-03-10',
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body,
  }).catch(failed);
  const { status } = response;
  if (status !== 200) {
    void response.body?.cancel().catch(() => {});
    checkGitHubAccess(response, errors);
    if (status === 409) throw new UserError(errors.conflict);
    if (status === 422)
      throw new UserError(body ? errors.rejected : errors.missing);
    failed();
  }
  const data: unknown = await response.json().catch(failed);
  if (request.aborted) failed();
  return data;
}

export async function githubLogin(
  token: string,
  signal: AbortSignal
): Promise<string> {
  const { login } = fields(await githubApi('/user', token, signal));
  if (typeof login !== 'string' || !/^[\w-]+$/.test(login))
    throw new UserError(errors.auth);
  return login;
}

export function encodePath(path: string) {
  return path.split('/').map(encodeURIComponent).join('/');
}

function decodeContent(data: unknown, sha: string, size: number) {
  const blob = fields(data);
  if (
    blob.sha !== sha ||
    blob.encoding !== 'base64' ||
    typeof blob.content !== 'string' ||
    blob.content.length > maxMarkdownBytes * 2
  )
    throw new UserError(integrationErrors.invalid);
  try {
    const bytes = atob(blob.content);
    if (bytes.length === size && !bytes.includes('\0')) {
      const buffer = new Uint8Array(size);
      for (let i = 0; i < size; i++) buffer[i] = bytes.charCodeAt(i);
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
        buffer
      );
    }
  } catch {
    // Invalid Base64 and malformed UTF-8 both make the file unreadable.
  }
  throw new UserError(integrationErrors.invalid);
}

async function readContents(
  file: GitHubFile,
  token: string,
  signal: AbortSignal,
  mode: 'read' | 'commit'
) {
  const [, owner, name, ...parts] = new URL(file.rawUrl).pathname.split('/');
  const repo = owner + '/' + name;
  const base = '/repos/' + repo;
  const full = parts.map(decodeURIComponent).join('/');
  const [namespace = '', explicitKind] =
    /^refs\/(heads|tags)\//.exec(full) ?? [];
  const source = full.slice(namespace.length);
  const [first = ''] = source.split('/');
  if (
    !first ||
    !source.includes('/') ||
    (mode === 'commit' && (commitRef.test(first) || explicitKind === 'tags'))
  )
    throw new UserError(errors.branch);

  // GitHub blob URLs don't mark the boundary between a slash branch and the path.
  async function matchingRefs(kind: 'heads' | 'tags') {
    const prefix = 'refs/' + kind + '/';
    const refs = await githubApi(
      base + '/git/matching-refs/' + kind + '/' + encodeURIComponent(first),
      token,
      signal
    );
    if (!Array.isArray(refs)) throw new UserError(errors.branch);
    return refs
      .map((item: unknown) => {
        const { ref } = fields(item);
        if (typeof ref !== 'string' || !ref.startsWith(prefix))
          throw new UserError(errors.branch);
        return ref.slice(prefix.length);
      })
      .filter((ref) => source.startsWith(ref + '/'));
  }
  async function resolveRef() {
    if (!namespace && commitRef.test(first)) return first;
    const branches = explicitKind === 'tags' ? [] : await matchingRefs('heads');
    if (branches.length > 1 || (mode === 'commit' && !branches.length))
      throw new UserError(errors.branch);
    const tags =
      explicitKind === 'heads' && mode === 'read'
        ? []
        : await matchingRefs('tags');
    const ref = branches[0] ?? tags[0];
    if (!ref) throw new UserError(errors.missing);
    if (branches.length + tags.length !== 1) throw new UserError(errors.branch);
    return ref;
  }
  const nameOrSha = await resolveRef();
  // Honor explicit namespaces on reads. A write always needs a unique branch name.
  const ref = mode === 'read' ? namespace + nameOrSha : nameOrSha;
  const path = source.slice(nameOrSha.length + 1);
  const contents = base + '/contents/' + encodePath(path);
  const fileData = fields(
    await githubApi(
      contents + '?ref=' + encodeURIComponent(ref),
      token,
      signal,
      {
        object: true,
      }
    )
  );
  const { type, path: remotePath, sha, size, encoding } = fileData;
  if (
    type !== 'file' ||
    remotePath !== path ||
    !isSha(sha) ||
    typeof size !== 'number' ||
    !Number.isSafeInteger(size) ||
    size < 0
  )
    throw new UserError(integrationErrors.invalid);
  if (size > maxMarkdownBytes) throw new UserError(integrationErrors.tooLarge);
  // Contents omits the payload above 1 MiB. Read the same immutable blob.
  const data =
    encoding === 'none'
      ? await githubApi(base + '/git/blobs/' + sha, token, signal)
      : fileData;
  return { repo, ref, path, sha, text: decodeContent(data, sha, size) };
}

export async function readAuthenticatedGitHubFile(
  file: GitHubFile,
  token: string,
  signal: AbortSignal
): Promise<PageDocument> {
  signal.throwIfAborted();
  const checked = checkedGitHubFile(file);
  const { text } = await readContents(checked, token, signal, 'read');
  return parseGitHubFile(checked, text, signal);
}

export async function getGitHubTarget(
  url: string,
  token: string,
  signal: AbortSignal
): Promise<GitHubTarget> {
  const file = githubFile(url);
  if (!file) throw new UserError(githubErrors.invalidUrl);
  const { ref, ...target } = await readContents(file, token, signal, 'commit');
  return { ...target, branch: ref };
}

export async function commitGitHubFile(
  { repo, branch, path, sha }: GitHubTarget,
  text: string,
  message: string,
  token: string,
  signal: AbortSignal
): Promise<string> {
  signal.throwIfAborted();
  const encoded = encodePath(path);
  const raw = `https://raw.githubusercontent.com/${repo}/${encodePath(branch)}/${encoded}`;
  if (
    !/^[\w-]+\/[\w.-]+$/.test(repo) ||
    githubFile(raw)?.rawUrl !== raw ||
    !isSha(sha)
  )
    throw new UserError(githubErrors.invalidUrl);
  if (branch.startsWith('refs/') || commitRef.test(branch))
    throw new UserError(errors.branch);
  if (!message.trim()) throw new UserError(errors.emptyCommitMessage);
  if (text.includes('\0')) throw new UserError(integrationErrors.invalid);
  const bytes = new TextEncoder().encode(text);
  if (bytes.byteLength > maxMarkdownBytes)
    throw new UserError(integrationErrors.tooLarge);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const body = JSON.stringify({
    message: message.trim(),
    content: btoa(binary),
    branch,
    sha,
  });
  const result = await githubApi(
    '/repos/' + repo + '/contents/' + encoded,
    token,
    signal,
    { body }
  );
  const commit = (result as { commit?: { sha?: unknown } } | null)?.commit?.sha;
  if (!isSha(commit)) throw new UserError(errors.unconfirmed);
  return 'https://github.com/' + repo + '/commit/' + commit;
}
