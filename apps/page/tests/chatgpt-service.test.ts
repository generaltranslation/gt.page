import assert from 'node:assert/strict';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import {
  prepareLogin,
  type Credentials,
} from '../src/remix/chatgpt-auth.server.ts';
import { createChatGPTService } from '../src/remix/chatgpt.server.ts';

type Service = ReturnType<typeof createChatGPTService>;
type Provider = NonNullable<Parameters<typeof createChatGPTService>[1]>;
const host = '127.0.0.1:9463';
const origin = 'http://' + host;
const model = { id: 'test-model', name: 'Test model' };
const edit = {
  model: model.id,
  prompt: 'Change the title',
  history: [],
  sources: { 'Page.tsx': 'export default () => <h1>Title</h1>' },
};
const proposal = {
  reply: 'Updated.',
  sources: { 'Page.tsx': 'export default () => <h1>New title</h1>' },
};

function setup(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), 'gt-page-chatgpt-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const credentials: Credentials = {
    accessToken: 'private-access',
    refreshToken: 'private-refresh',
    idToken: 'private-id',
    clientId: 'oaiapp_local',
    subject: 'private-subject',
    email: 'one@example.com',
    scopes: ['resource.invoke', 'chatgpt.tokens.use.direct'],
    expiresAt: Date.now() + 3600_000,
  };
  const api = {
    prepareLogin: t.mock.fn(prepareLogin),
    finishLogin: t.mock.fn<Provider['finishLogin']>(async () => ({
      ...credentials,
    })),
    refreshLogin: t.mock.fn<Provider['refreshLogin']>(async (current) => ({
      ...current,
      accessToken: 'private-renewed',
      refreshToken: 'private-rotated',
      expiresAt: Date.now() + 3600_000,
    })),
    revokeLogin: t.mock.fn<Provider['revokeLogin']>(async () => true),
    listModels: t.mock.fn<Provider['listModels']>(async () => [model]),
    editWithChatGPT: t.mock.fn<Provider['editWithChatGPT']>(
      async () => proposal
    ),
  };
  const service = createChatGPTService(directory, api);
  return { directory, api, credentials, service };
}

function browser(service: Service) {
  let cookie = '';
  async function send(request: Request) {
    const response = await service(request);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) {
      assert.match(setCookie, /HttpOnly/i);
      assert.match(setCookie, /SameSite=Lax/i);
      cookie = setCookie.split(';')[0]!;
    }
    assert.doesNotMatch(
      await response.clone().text(),
      /private-|callback-code/
    );
    return response;
  }
  return {
    restart(next: Service) {
      service = next;
    },
    post(
      action: string,
      extra: object = {},
      headers: Record<string, string> = {}
    ) {
      return send(
        new Request(origin + '/auth/chatgpt', {
          method: 'POST',
          headers: {
            host,
            origin,
            cookie,
            'content-type': 'application/json',
            ...headers,
          },
          body: JSON.stringify({ action, account: 0, ...extra }),
        })
      );
    },
    callback(state: string) {
      const params = new URLSearchParams({
        state,
        code: 'callback-code',
        client_id: 'oaiapp_local',
      });
      return send(
        new Request(origin + '/auth/callback?' + params, {
          headers: { host, cookie },
        })
      );
    },
  };
}

type Browser = ReturnType<typeof browser>;

async function start(client: Browser, account = -1) {
  await client.post('status');
  const response = await client.post('login', { account });
  assert.equal(response.status, 200);
  const { url } = await response.json();
  const state = new URL(url).searchParams.get('state');
  assert.ok(state);
  return state;
}

async function signIn(client: Browser) {
  const state = await start(client);
  const result = await client.callback(state);
  assert.equal(result.status, 200);
  const page = await result.text();
  assert.ok(!page.includes(state));
  assert.match(page, /history\.replaceState.*window\.close/);
  const nonce = page.match(/<script nonce="([^"]+)"/)?.[1];
  assert.ok(nonce);
  assert.ok(
    result.headers
      .get('content-security-policy')
      ?.includes("'nonce-" + nonce + "'")
  );
}

test('a stale chat cannot use or disconnect a different account', async (t) => {
  const { service, api } = setup(t);
  const client = browser(service);
  await signIn(client);
  for (const action of ['models', 'edit', 'logout', 'cancel', 'welcome'])
    assert.equal(
      (await client.post(action, { ...edit, account: 1 })).status,
      409
    );
  assert.equal(api.listModels.mock.callCount(), 0);
  assert.equal(api.editWithChatGPT.mock.callCount(), 0);
  assert.equal(api.revokeLogin.mock.callCount(), 0);
  assert.equal((await client.post('edit', edit)).status, 200);
});

test('rejects cross-origin and forwarded requests before creating a session', async (t) => {
  const { service, api, directory } = setup(t);
  const client = browser(service);
  for (const [header, value] of [
    ['origin', 'https://example.com'],
    ['host', 'example.com'],
    ['origin', 'http://127.0.0.1:8080'],
    ['origin', 'null'],
    ['x-forwarded-host', host],
    ['x-forwarded-for', '127.0.0.1'],
    ['forwarded', 'for=127.0.0.1'],
    ['content-type', 'text/plain'],
  ] as const) {
    const response = await client.post('status', {}, { [header]: value });
    assert.equal(response.status, 403);
    assert.ok(!response.headers.has('set-cookie'));
  }
  assert.equal((await client.post('models')).status, 401);
  await client.post('status');
  assert.equal((await client.post('models')).status, 401);
  assert.equal((await client.post('edit', edit)).status, 401);
  assert.equal(api.listModels.mock.callCount(), 0);
  assert.equal(api.editWithChatGPT.mock.callCount(), 0);
  assert.deepEqual(readdirSync(directory), []);
});

test('binds OAuth state to its browser and consumes a callback only once', async (t) => {
  const { service, api } = setup(t);
  const client = browser(service);
  const stranger = browser(service);
  const state = await start(client);
  assert.equal((await (await client.post('status')).json()).pending, true);
  await stranger.post('status');
  assert.equal((await stranger.callback(state)).status, 400);
  assert.equal((await client.callback('wrong')).status, 400);
  assert.equal(api.finishLogin.mock.callCount(), 0);
  assert.equal((await client.callback(state)).status, 200);
  assert.equal((await client.callback(state)).status, 400);
  assert.equal(api.finishLogin.mock.callCount(), 1);
  assert.equal((await stranger.post('models')).status, 401);
  const cancelled = await start(stranger);
  await stranger.post('cancel');
  assert.equal((await stranger.callback(cancelled)).status, 400);
  assert.equal(api.finishLogin.mock.callCount(), 1);
});

test('keeps tokens server-side, persists a session, edits and reconnects the saved registration', async (t) => {
  const { directory, service, api, credentials } = setup(t);
  const client = browser(service);
  await signIn(client);
  const connected = await (await client.post('status')).json();
  assert.deepEqual(connected, {
    accounts: ['one@example.com · 1'],
    active: 0,
    pending: false,
    welcome: true,
  });
  await client.post('welcome');
  const profile = join(directory, readdirSync(directory)[0]!);
  if (process.platform !== 'win32')
    assert.equal(statSync(profile).mode & 0o777, 0o600);
  client.restart(createChatGPTService(directory, api));
  assert.deepEqual(await (await client.post('status')).json(), {
    ...connected,
    welcome: false,
  });
  assert.deepEqual(await (await client.post('models')).json(), {
    models: [model],
  });
  assert.deepEqual(await (await client.post('edit', edit)).json(), proposal);
  assert.equal(
    api.listModels.mock.calls[0]!.arguments[0],
    credentials.accessToken
  );
  const [token, input, signal] = api.editWithChatGPT.mock.calls[0]!.arguments;
  assert.equal(token, credentials.accessToken);
  assert.partialDeepStrictEqual(input, edit);
  assert.equal(signal.aborted, false);
  assert.equal(api.refreshLogin.mock.callCount(), 0);

  const loggedOut = await (await client.post('logout')).json();
  assert.equal(loggedOut.active, -1);
  assert.deepEqual(loggedOut.accounts, connected.accounts);
  assert.deepEqual(api.revokeLogin.mock.calls[0]!.arguments[0], credentials);
  assert.doesNotMatch(
    readFileSync(profile, 'utf8'),
    /private-(access|refresh|id)|Change the title|Page\.tsx/
  );
  assert.equal((await client.post('edit', edit)).status, 401);
  client.restart(createChatGPTService(directory, api));
  await start(client, 0);
  const [first, again] = api.prepareLogin.mock.calls;
  const { hostId } = first!.arguments[0];
  assert.match(hostId, /^urn:uuid:/);
  assert.partialDeepStrictEqual(again!.arguments[0], {
    hostId,
    subject: credentials.subject,
    clientId: credentials.clientId,
    redirectUri: origin + '/auth/callback',
  });
});

test('refreshes before inference and revokes the rotated token after restart', async (t) => {
  const { directory, service, api, credentials } = setup(t);
  credentials.expiresAt = Date.now();
  const client = browser(service);
  await signIn(client);
  assert.equal((await client.post('models')).status, 200);
  assert.equal(api.listModels.mock.calls[0]!.arguments[0], 'private-renewed');
  client.restart(createChatGPTService(directory, api));
  assert.equal((await client.post('edit', edit)).status, 200);
  assert.equal(
    api.editWithChatGPT.mock.calls[0]!.arguments[0],
    'private-renewed'
  );
  assert.equal(api.refreshLogin.mock.callCount(), 1);
  api.revokeLogin.mock.mockImplementation(async () => false);
  const result = await (await client.post('logout')).json();
  assert.equal(
    api.revokeLogin.mock.calls[0]!.arguments[0].refreshToken,
    'private-rotated'
  );
  assert.match(result.notice, /couldn’t confirm.*signed out.*ChatGPT settings/);
  assert.equal(result.active, -1);
  client.restart(createChatGPTService(directory, api));
  assert.equal((await client.post('models')).status, 401);
});

test('keeps provider exceptions out of callback, status and inference responses', async (t) => {
  const { service, api, credentials } = setup(t);
  const client = browser(service);
  const fail = async () => {
    throw Error(credentials.accessToken);
  };
  api.finishLogin.mock.mockImplementationOnce(fail);
  const state = await start(client);
  await client.callback(state);
  assert.equal((await client.callback(state)).status, 400);
  const before = await (await client.post('status')).json();
  assert.equal(before.active, -1);
  assert.match(before.notice, /couldn’t verify.*start a new sign-in/);
  await signIn(client);
  api.editWithChatGPT.mock.mockImplementationOnce(fail);
  assert.equal((await client.post('edit', edit)).status, 502);
  assert.equal((await client.post('edit', edit)).status, 200);
});
