import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { paths, productIds, products } from '../src/navigation.ts';

const entry = new URL('../dist/server/server.js', import.meta.url);
const { default: server } = await import(entry.href);
const origin = 'https://preview.example';
const guides = paths.map(({ path, file }) => ({
  path,
  markdown: readFileSync('content/' + file, 'utf8'),
}));

async function readText(path: string, status = 200) {
  const response: Response = await server.fetch(
    new Request(origin + '/' + path)
  );
  assert.equal(response.status, status, path);
  assert.match(
    response.headers.get('content-type') ?? '',
    /^text\/plain\b/,
    path
  );
  return response.text();
}

test('each Markdown URL serves exactly the guide source', async () => {
  for (const { path, markdown } of guides) {
    assert.equal(await readText(path + '.md'), markdown, path);
  }
  await readText('grader/missing.md', 404);
});

test('the index links to every guide on the request origin and the full index contains them in order', async () => {
  const index = await readText('llms.txt');
  for (const id of productIds)
    assert.ok(index.includes('## ' + products[id].name + '\n'));
  assert.deepEqual(
    Array.from(index.matchAll(/\]\(([^)]+)\)/g), (match) => match[1]),
    guides.map(({ path }) => origin + '/' + path + '.md')
  );
  assert.equal(
    await readText('llms-full.txt'),
    guides.map(({ markdown }) => markdown).join('\n')
  );
});
