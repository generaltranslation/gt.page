import test from 'node:test';
import assert from 'node:assert/strict';
import { createDevice, gtPageClientId } from '../src/githubDevice.ts';

const challenge = {
  verification_uri: 'https://github.com/login/device',
  user_code: 'AAAA-BBBB',
  device_code: 'device-secret',
  interval: 5,
  expires_in: 60,
};
const signal = new AbortController().signal;

test('only the bundled GitHub registration offers to install GT Page', () => {
  const open = async () => {};
  assert.match(gtPageClientId, /^Iv[0-9a-zA-Z]{18}$/);
  assert.equal(createDevice(gtPageClientId, open).canInstall, true);
  assert.equal(createDevice('other-app', open).canInstall, false);
});

test('missing or rejected client configuration never opens the browser', async (t) => {
  const open = t.mock.fn(async () => {});
  let error = 'device_flow_disabled';
  const calls = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error })
  );
  for (const id of ['', '  '])
    await assert.rejects(createDevice(id, open).start(signal), {
      code: 'setup',
    });
  assert.equal(calls.mock.callCount(), 0);
  const auth = createDevice('test-client', open);
  await assert.rejects(auth.start(signal), { code: 'setup' });
  error = 'incorrect_client_credentials';
  await assert.rejects(auth.start(signal), { code: 'setup' });
  assert.equal(calls.mock.callCount(), 2);
  assert.equal(open.mock.callCount(), 0);
});

test('device sign-in keeps credentials in main, respects backoff and disconnects', async (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const replies = [
    challenge,
    { error: 'authorization_pending' },
    { error: 'slow_down' },
    { access_token: 'test-grant' },
    { login: 'writer' },
  ];
  const calls = t.mock.method(
    globalThis,
    'fetch',
    async (url: string, init: RequestInit) => {
      assert.equal(init.redirect, 'error');
      if (url.endsWith('/user')) {
        assert.equal(url, 'https://api.github.com/user');
        assert.equal(
          new Headers(init.headers).get('authorization'),
          'Bearer test-grant'
        );
      } else {
        assert.equal(init.method, 'POST');
        assert.ok(init.body instanceof URLSearchParams);
        assert.equal(init.body.get('client_id'), 'test-client');
        if (url.endsWith('/access_token'))
          assert.equal(init.body.get('device_code'), 'device-secret');
      }
      return Response.json(replies.shift());
    }
  );
  const opened: string[] = [];
  const auth = createDevice('test-client', async (url) => {
    opened.push(url);
  });
  assert.deepEqual(await auth.start(signal), {
    code: 'AAAA-BBBB',
    interval: 5,
  });
  assert.deepEqual(opened, [challenge.verification_uri]);
  for (now of [0, 5000, 10000, 15000])
    assert.deepEqual(await auth.poll(signal), { ready: false });
  assert.equal(calls.mock.callCount(), 3);
  now = 20000;
  assert.deepEqual(await auth.poll(signal), { ready: true });
  await assert.rejects(auth.session('//other.test/user', signal), {
    code: 'invalid',
  });
  assert.deepEqual(await auth.session('/user', signal), { login: 'writer' });
  auth.close();
  await assert.rejects(auth.session('/user', signal), { code: 'disconnected' });
  assert.equal(calls.mock.callCount(), 5);
});

test('rejects unexpected destinations and discards late replies after cancellation', async (t) => {
  const opened: string[] = [];
  const auth = createDevice('id', async (url) => {
    opened.push(url);
  });
  const mock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ ...challenge, verification_uri: 'https://other.test/' })
  );
  await assert.rejects(auth.start(signal), { code: 'unavailable' });
  mock.mock.mockImplementation(async () => Response.json(challenge));
  const pending = auth.start(signal);
  auth.close();
  await assert.rejects(pending, { code: 'cancelled' });
  assert.deepEqual(opened, []);
});

test('device sign-in authorizes branch updates and single-file commits', async (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const auth = createDevice('id', async () => {});
  const mock = t.mock.method(
    globalThis,
    'fetch',
    async (url: string, init: RequestInit) => {
      if (url.endsWith('/device/code')) return Response.json(challenge);
      if (url.endsWith('/oauth/access_token'))
        return Response.json({ access_token: 'grant' });
      const headers = new Headers(init.headers);
      assert.equal(headers.get('authorization'), 'Bearer grant');
      assert.equal(headers.get('content-type'), 'application/json');
      assert.equal(init.redirect, 'error');
      return Response.json({
        url,
        method: init.method,
        body: JSON.parse(String(init.body)),
      });
    }
  );
  await auth.start(signal);
  now = 5000;
  await auth.poll(signal);
  const refs = '/repos/owner/docs/git/refs';
  const sha = 'a'.repeat(40);
  for (const [method, path, body] of [
    ['POST', refs, { ref: 'refs/heads/drafts', sha }],
    ['PATCH', refs + '/heads/drafts', { sha, force: false }],
    [
      'PUT',
      '/repos/owner/docs/contents/README.md',
      { branch: 'drafts', message: 'Edit the draft', content: 'SGk=', sha },
    ],
  ] as const) {
    assert.deepEqual(await auth.session(path, signal, { method, body }), {
      url: 'https://api.github.com' + path,
      method,
      body,
    });
  }
  assert.equal(mock.mock.callCount(), 5);
});
