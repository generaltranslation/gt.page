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
      /Switch documentation.*Get Started.*Quickstart.*Guides.*Reference/s
    );
    for (const label of ['On this page', 'Copy page', 'Next steps']) {
      assert.ok(html.includes(`aria-label="${label}"`), `Missing ${label}`);
    }

    assert.ok(html.includes('aria-label="More ways to use this page"'));
    assert.ok(html.includes(`href="${path}.md"`));
    const markdown = encodeURIComponent('https://docs.example' + path + '.md');
    for (const url of ['https://claude.ai/new', 'https://chatgpt.com/']) {
      const prompt = html.split(`href="${url}?q=`)[1]?.split('"')[0];
      assert.ok(prompt?.endsWith(markdown), `Missing guide URL for ${url}`);
    }
    for (const item of [
      'View as Markdown',
      'LLMs.txt',
      'LLMs full',
      'Open in Claude',
      'Open in ChatGPT',
    ]) {
      assert.ok(html.includes(item), item);
    }
    const header = html.match(/<header\b[^>]*>(.*?)<\/header>/s)?.[1];
    assert.ok(header, 'Missing docs header');
    assert.ok(header.includes('aria-label="Search docs"'));
    assert.ok(sidebar.includes(`aria-label="Switch documentation, ${name}"`));
    assert.match(
      sidebar,
      /href="\/page".*gt\.page.*href="\/grader".*gt-grader/s
    );
  });
}
