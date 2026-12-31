import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import client from '../public/oauth/client.json' with { type: 'json' };
import { privacy, summary, terms } from '../src/legal/messages.en-US.ts';

const build = new URL('../dist/', import.meta.url);
const { default: server } = (await import(
  new URL('server/server.js', build).href
)) as {
  default: { fetch(request: Request): Promise<Response> };
};

test('the public OAuth identity links to its built logo, connections page and policies', async () => {
  const home = await server.fetch(new Request(client.client_uri));
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.ok(html.includes(client.client_name));
  for (const name of ['Google Docs', 'Pangram', 'ChatGPT', 'GitHub'])
    assert.ok(html.includes(name), name);
  for (const url of [client.policy_uri, client.tos_uri]) {
    assert.ok(html.includes('href="' + new URL(url).pathname + '"'));
  }
  const json = readFileSync(
    new URL('client' + new URL(client.client_id).pathname, build),
    'utf8'
  );
  assert.deepEqual(JSON.parse(json), client);
  const png = readFileSync(
    new URL('client' + new URL(client.logo_uri).pathname, build)
  );
  assert.equal(png.toString('ascii', 1, 4), 'PNG');
  assert.equal(png.readUInt32BE(16), png.readUInt32BE(20));
  assert.ok(png.length < 1_000_000);
});

// TanStack splits routes during the production build. Source imports alone
// don't tell us which scripts and styles the editor asks the browser to load.
test('opening the editor does not load legal pages or their assets', async () => {
  async function assets(path: string) {
    const response = await server.fetch(new Request('https://gt.page' + path));
    assert.equal(response.status, 200);
    const html = await response.text();
    const links = html.matchAll(
      /(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g
    );
    const files = new Set(Array.from(links, (link) => link[1]!));
    assert.ok(files.size, path);
    return files;
  }

  const editor = await assets('/');
  const shell = await assets('/downloads');
  for (const path of ['/legal', '/legal/terms', '/legal/privacy']) {
    for (const file of await assets(path)) {
      // Shared icons can otherwise introduce a separate preload on the editor.
      if (!shell.has(file)) assert.ok(!editor.has(file), file);
    }
  }
  for (const file of editor) {
    const source = readFileSync(new URL('client' + file, build), 'utf8');
    assert.ok(!source.includes('.legal-document-shell'), file);
    for (const [opening] of summary.paragraphs) {
      assert.ok(!source.includes(opening), file);
    }
    for (const policy of [terms, privacy]) {
      assert.ok(!source.includes(policy.introduction[0]!), file);
    }
  }
});
