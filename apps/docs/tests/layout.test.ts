import assert from 'node:assert/strict';
import test from 'node:test';

// Exercise TanStack Start's production entry without binding a port.
const entry = new URL('../dist/server/server.js', import.meta.url);
const { default: server } = await import(entry.href);

for (const [path, name] of [
  ['/page', 'gt.page'],
  ['/grader', 'gt-grader'],
] as const) {
  test(`${name} opens directly into the shared docs layout`, async () => {
    const response: Response = await server.fetch(
      new Request('https://docs.example' + path, {
        headers: { accept: 'text/html' },
      })
    );
    assert.equal(response.status, 200);
    const html = await response.text();

    const sidebar = html.match(/<aside\b[^>]*>(.*?)<\/aside>/s)?.[1];
    assert.ok(sidebar, 'Missing docs sidebar');
    assert.match(
      sidebar,
      /Search docs.*Get Started.*Quickstart.*Guides.*Reference/s
    );
    for (const label of ['On this page', 'Copy page', 'Next steps']) {
      assert.ok(html.includes(`aria-label="${label}"`), `Missing ${label}`);
    }

    const header = html.match(/<header\b[^>]*>(.*?)<\/header>/s)?.[1];
    assert.ok(header, 'Missing docs header');
    assert.ok(header.includes(`aria-label="Switch documentation, ${name}"`));
    assert.match(
      header,
      /href="\/page".*gt\.page.*href="\/grader".*gt-grader/s
    );
  });
}
