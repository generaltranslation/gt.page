import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';
import type { RootContent } from 'mdast';
import { grade } from 'gt-grader';
import { searchGuides } from '../src/query.ts';
import { compileGuide } from '../markdown.ts';
import { paths, productIds, products, groups } from '../src/navigation.ts';

const guides = new Map(
  paths.map(({ path, file }) => [
    path,
    compileGuide(readFileSync('content/' + file, 'utf8')),
  ])
);

test('each guide has one route and the switcher lists GT Page before gt-grader', () => {
  const files = globSync('**/*.md', { cwd: 'content' }).map((file) =>
    file.replaceAll('\\', '/')
  );
  assert.deepEqual(paths.map(({ file }) => file).sort(), files.sort());
  assert.equal(guides.size, paths.length);
  assert.deepEqual(
    productIds.map((key) => products[key].name),
    ['GT Page', 'gt-grader']
  );
  for (const product of productIds) {
    assert.deepEqual(
      groups[product].map((group) => group.title),
      ['Get Started', 'Guides', 'Reference']
    );
    const first = paths.find((item) => item.product === product);
    assert.equal(first?.path, product);
    assert.equal(first.slug, 'index');
    assert.equal(
      guides.get(product)?.title,
      products[product].name + ' Quickstart'
    );
  }
});

test('every guide has a title, description and matching table of contents anchors', () => {
  for (const [path, guide] of guides) {
    assert.ok(guide.title.trim() && guide.description.trim(), path);
    assert.ok(guide.sections.length > 0, path);
    const headings = guide.body.filter((node) => node.type === 'heading');
    assert.ok(
      headings.every((node) => node.depth > 1),
      path
    );
    assert.deepEqual(
      headings.filter((node) => node.depth === 2).map((node) => node.data),
      guide.sections.map(({ id }) => ({ id })),
      path
    );
    for (const section of guide.sections) {
      assert.match(section.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, path);
      assert.ok(
        section.title.trim() && section.text.trim(),
        path + '#' + section.id
      );
    }
  }
});

test('the compiler rejects missing metadata and ambiguous section links', () => {
  assert.throws(() => compileGuide('# Title\n\n## Heading'), /description/);
  const intro = '# Title\n\nA short description.\n\n';
  assert.throws(() => compileGuide(intro + '## !!!'), /heading/);
  assert.throws(
    () => compileGuide(intro + '## Try it!\n\n## Try it'),
    /heading/
  );
});

function* links(nodes: RootContent[]): Generator<string> {
  for (const node of nodes) {
    if (node.type === 'link') yield node.url;
    if ('children' in node) yield* links(node.children);
  }
}

test('section links and nested Markdown links resolve to existing guides and anchors', () => {
  const origin = 'https://docs.example';
  for (const [path, guide] of guides) {
    const anchors = guide.sections.map(({ id }) => '#' + id);
    for (const href of [...anchors, ...links(guide.body)]) {
      const target = new URL(href, origin + '/' + path);
      if (target.origin !== origin) continue;
      const destination = guides.get(target.pathname.slice(1) || 'page');
      const message = path + ' links to ' + href;
      assert.ok(destination, message);
      if (target.hash) {
        const id = decodeURIComponent(target.hash.slice(1));
        assert.ok(
          destination.sections.some((section) => section.id === id),
          message
        );
      }
    }
  }
});

test('syntax highlighting escapes markup and leaves the original code available to copy', () => {
  const snippet = "const tag = '<button>';";
  const guide = compileGuide(
    '# Guide\n\nIntro.\n\n## Demo\n\n```ts\n' + snippet + '\n```'
  );
  const code = guide.body.find((node) => node.type === 'code');
  assert.ok(code?.data && 'highlight' in code.data);
  assert.equal(code.value, snippet);
  assert.match(String(code.data.highlight), /class="hljs-keyword"/);
  assert.match(String(code.data.highlight), /&lt;button&gt;/);
  assert.doesNotMatch(guide.sections[0]!.text, /const tag/);
});

test('the writing guide highlights the phrase described in the instructions', () => {
  const guide = guides.get('page/writing')!;
  const samples = guide.body.filter(
    (node) => node.type === 'code' && node.lang === 'example'
  );
  assert.equal(samples.length, 1);
  const sample = samples[0];
  assert.ok(sample?.type === 'code');
  const { issues } = grade(sample.value);
  const passive = issues.find((issue) => issue.type === 'english.passive');
  assert.ok(passive);
  assert.equal(
    sample.value.slice(passive.range.start, passive.range.end),
    'was written'
  );
  const revised = sample.value.replace(
    'The letter was written by Sam.',
    'Sam wrote the letter.'
  );
  assert.ok(
    !grade(revised).issues.some((issue) => issue.type === 'english.passive')
  );
});

test('search ranks titles first and can jump to a specific section across products', () => {
  const index = paths.map((item) => {
    const guide = guides.get(item.path)!;
    return { ...item, ...guide, label: guide.title };
  });
  assert.equal(searchGuides(index, '   ').length, index.length);
  assert.deepEqual(searchGuides(index, 'zzzznoresult'), []);
  const api = searchGuides(index, '  API   REFERENCE ')[0];
  assert.equal(api?.guide.path, 'grader/api');
  assert.equal(api.hash, '');
  assert.equal(
    searchGuides(index, 'How do I recover my draft?')[0]?.guide.path,
    'page/documents'
  );
  const restore = searchGuides(index, 'Restore a version')[0];
  assert.equal(restore?.guide.path, 'page/documents');
  assert.equal(restore.hash, 'save-and-restore-a-version');
});
