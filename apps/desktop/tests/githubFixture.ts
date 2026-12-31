import assert from 'node:assert/strict';
import { appOrigin } from '../../page/src/library/platform.ts';
import { createGitHub } from '../src/github.ts';
import {
  GitHubError,
  type GitHubApi,
  type GitHubDevice,
} from '../src/githubApi.ts';

export function request(
  input: unknown,
  signal?: AbortSignal,
  origin = appOrigin
) {
  return new Request(origin + '/github', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal,
    body: JSON.stringify(input),
  });
}

export const grant = { code: 'CODE-TEST', interval: 5 };

function fakeDevice(session: GitHubApi): GitHubDevice {
  let pending = false;
  return {
    async start() {
      pending = true;
      return grant;
    },
    async poll() {
      if (!pending) throw new GitHubError('expired');
      pending = false;
      return { ready: true };
    },
    session,
    close() {
      pending = false;
    },
  };
}

export function client(source: GitHubApi | GitHubDevice) {
  const github = createGitHub(
    typeof source === 'function' ? fakeDevice(source) : source
  );
  async function send(input: unknown, signal?: AbortSignal) {
    const response = await github.handle(request(input, signal));
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const result = await response.json();
    assert.equal(response.ok, !result.error);
    return result;
  }
  async function connect() {
    assert.deepEqual(await send({ action: 'start' }), grant);
    const result = await send({ action: 'poll' });
    assert.equal(typeof result.login, 'string');
    return result;
  }
  return { ...github, send, connect };
}
