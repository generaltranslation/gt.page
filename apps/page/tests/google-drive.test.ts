import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { GoogleClient, GoogleError } from '../src/library/googleClient.ts';

const mime = 'application/vnd.google-apps.document';
const config = { clientId: 'client', apiKey: 'public-key', appId: '123' };
const drive = 'https://www.googleapis.com/drive/v3/files';

async function setup(t: TestContext) {
  const client = new GoogleClient(config, true);
  const requests: Request[] = [];
  const responses: Response[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url === '/google/authorize')
      return Response.json({
        session: { value: 'temporary', expires: Date.now() + 3600000 },
      });
    requests.push(new Request(url, init));
    return responses.shift();
  });
  await client.connect();
  return { client, requests, responses };
}

test('creating a native Doc and renaming it write only its title to Google', async (t) => {
  const { client, requests, responses } = await setup(t);
  responses.push(
    Response.json({ documentId: 'doc_1' }),
    Response.json({ id: 'doc_1' })
  );
  const id = await client.create('  Opening lines  ');
  assert.equal(id, 'doc_1');
  await client.rename(id, '  New opening  ');
  const create = requests[0]!;
  const rename = requests[1]!;
  assert.equal(
    create.url,
    'https://docs.googleapis.com/v1/documents?fields=documentId'
  );
  assert.equal(create.method, 'POST');
  assert.deepEqual(await create.json(), { title: 'Opening lines' });
  assert.equal(rename.url, drive + '/doc_1?supportsAllDrives=true&fields=id');
  assert.equal(rename.method, 'PATCH');
  assert.deepEqual(await rename.json(), { name: 'New opening' });
  for (const request of requests) {
    assert.equal(request.headers.get('Authorization'), 'Bearer temporary');
    assert.equal(request.credentials, 'omit');
    assert.equal(request.redirect, 'error');
  }
});

test('recent Docs returns authorized titles in Drive order, including shared drives and partial pages', async (t) => {
  const { client, requests, responses } = await setup(t);
  const entries = Array.from({ length: 20 }, (_, i) => ({
    id: 'id_' + i,
    name: 'Title ' + i,
    modifiedTime: '2026-01-01T10:00:00Z',
  }));
  responses.push(
    Response.json({ files: [], nextPageToken: 'next/?&' }),
    Response.json({
      files: [{ id: '../a', name: 'Malformed' }, { id: 'missing' }, entries[0]],
      nextPageToken: 'last',
    }),
    Response.json({ files: entries, nextPageToken: 'unused' })
  );
  assert.deepEqual(
    await client.recent(),
    entries.map(({ id, name, modifiedTime }) => ({
      id,
      title: name,
      modified: Date.parse(modifiedTime),
    }))
  );
  assert.equal(requests.length, 3);
  const { searchParams } = new URL(requests[0]!.url);
  assert.equal(
    searchParams.get('q'),
    "mimeType = '" + mime + "' and trashed = false"
  );
  assert.equal(searchParams.get('orderBy'), 'modifiedTime desc');
  assert.equal(searchParams.get('pageSize'), '20');
  assert.equal(
    searchParams.get('fields'),
    'nextPageToken,files(id,name,modifiedTime)'
  );
  assert.equal(searchParams.get('supportsAllDrives'), 'true');
  assert.equal(searchParams.get('includeItemsFromAllDrives'), 'true');
  assert.equal(
    new URL(requests[1]!.url).searchParams.get('pageToken'),
    'next/?&'
  );
  for (const request of requests) {
    assert.equal(request.method, 'GET');
    assert.equal(request.url.split('?')[0], drive);
  }
});

test('rename permission is independent of edit access, and rejected changes report a failure', async (t) => {
  const { client, requests, responses } = await setup(t);
  await assert.rejects(
    client.rename('../wrong', 'Title'),
    new GoogleError('file')
  );
  await assert.rejects(client.create('   '), new GoogleError('invalid'));
  await assert.rejects(client.rename('id', '   '), new GoogleError('invalid'));
  assert.equal(requests.length, 0);
  responses.push(
    Response.json({ mimeType: mime, capabilities: { canRename: true } }),
    Response.json({
      mimeType: mime,
      capabilities: { canEdit: true, canModifyContent: true },
    }),
    Response.json({}, { status: 403 }),
    Response.json({ id: 'wrong' }),
    Response.json({ documentId: '../invalid' }),
    Response.json({}, { status: 401 })
  );
  assert.ok((await client.metadata('id')).canRename);
  assert.match(requests[0]!.url, /canRename/);
  assert.ok(!(await client.metadata('id')).canRename);
  await assert.rejects(client.rename('id', 'Title'), new GoogleError('denied'));
  await assert.rejects(
    client.rename('id', 'Title'),
    new GoogleError('unavailable')
  );
  await assert.rejects(client.create('Title'), new GoogleError('unavailable'));
  await assert.rejects(client.recent(), new GoogleError('expired'));
  assert.equal(client.connected, false);
});
