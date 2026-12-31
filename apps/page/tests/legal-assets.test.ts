import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { privacy, summary, terms } from '../src/legal/messages.en-US.ts';

// TanStack splits routes during the production build. Source imports alone
// don't tell us which scripts and styles the editor asks the browser to load.
test('opening the editor does not load legal pages or their assets', async () => {
  const build = new URL('../dist/', import.meta.url);
  const { default: server } = (await import(
    new URL('server/server.js', build).href
  )) as {
    default: { fetch(request: Request): Promise<Response> };
  };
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
