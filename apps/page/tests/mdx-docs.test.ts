import assert from 'node:assert/strict';
import test from 'node:test';
import { history, undo } from 'prosemirror-history';
import { EditorState } from 'prosemirror-state';
import { parseMarkdown } from '../src/editor/markdown.ts';
import { docsBlock, editItem } from '../src/editor/mdxDocs.ts';
import { serializeMarkdown } from '../src/editor/serializeMarkdown.ts';

function block(source: string) {
  return parseMarkdown(source, 'mdx')!.child(0);
}

test('docs groups preserve their nested, editable children in both directions', () => {
  const source = [
    '<Cards>',
    '  <Card title="CLI" href="/docs/cli/quickstart">Translate **files**.</Card>',
    '  <Card title="Core" description="The translation library" />',
    '</Cards>',
    '',
    '<Accordions className="faq-accordions">',
    '  <Accordion title="What is a locale?">',
    '    <Callout type="warn">Language and region.</Callout>',
    '  </Accordion>',
    '</Accordions>',
    '',
    '<Files>',
    '  <Folder name="src" defaultOpen>',
    '    <File name="i18n.ts" />',
    '  </Folder>',
    '</Files>',
  ].join('\n');
  const doc = parseMarkdown(source, 'mdx')!;
  for (const tree of [doc, parseMarkdown(serializeMarkdown(doc), 'mdx')!]) {
    tree.check();
    const tags: string[] = [];
    tree.descendants((node) => {
      if (node.type.name === 'mdx_component') tags.push(docsBlock(node)!.kind);
    });
    assert.deepEqual(tags, [
      'Cards',
      'Card',
      'Card',
      'Accordions',
      'Accordion',
      'Callout',
      'Files',
      'Folder',
      'File',
    ]);
    const [cards, faq, files] = tree.children;
    assert.equal(docsBlock(cards!.child(0))?.href, '/docs/cli/quickstart');
    assert.equal(cards!.child(0).textContent, 'Translate files.');
    assert.equal(
      docsBlock(cards!.child(1))?.description,
      'The translation library'
    );
    assert.equal(docsBlock(faq!.child(0).child(0))?.tone, 'warning');
    assert.equal(docsBlock(files!.child(0))?.defaultOpen, true);
    assert.equal(docsBlock(files!.child(0).child(0))?.label, 'i18n.ts');
  }
});

test('visual rename changes one static label, preserves JSX and is undoable', () => {
  const source =
    '<Accordion title={"Old"} icon={<Book />} data-id={custom()}>Use **this**.</Accordion>';
  const doc = parseMarkdown(source, 'mdx')!;
  const state = EditorState.create({ doc, plugins: [history()] });
  const value = 'One <T> & "two"';
  const open = editItem(doc.child(0), value);
  assert.ok(open);
  const renamed = state.apply(state.tr.setNodeAttribute(0, 'open', open));
  const result = serializeMarkdown(renamed.doc).trim();
  assert.equal(
    result,
    source.replace('{"Old"}', '"One &lt;T&gt; &amp; &quot;two&quot;"')
  );
  assert.equal(docsBlock(block(result))?.label, value);
  assert.ok(undo(renamed, (tr) => assert.ok(tr.doc.eq(doc))));
  assert.equal(
    editItem(block('<File name="old.ts" />'), 'new.ts'),
    '<File name="new.ts" />'
  );
  assert.equal(editItem(block('<File name={path} />'), 'x'), undefined);
  assert.equal(editItem(doc.child(0), '  '), undefined);
  const card = block(
    '<Card title="Build" description="Old" href="/docs/cli" />'
  );
  assert.equal(
    editItem(card, 'New & improved', 'description'),
    '<Card title="Build" description="New &amp; improved" href="/docs/cli" />'
  );
  assert.equal(editItem(doc.child(0), 'New', 'description'), undefined);
});

test('site-specific components and their wrappers use generic editable JSX', () => {
  const source = [
    '<div className="intro-stack-cards">',
    '  <IntroFeature icon="libraries" title="Libraries">Something **new**.</IntroFeature>',
    '</div>',
  ].join('\n');
  for (const mode of ['mdx', 'md', 'paste'] as const) {
    const doc = parseMarkdown(source, mode)!;
    const wrapper = doc.child(0);
    const feature = wrapper.child(0);
    assert.equal(wrapper.attrs.name, 'div');
    assert.equal(feature.attrs.name, 'IntroFeature');
    assert.equal(docsBlock(wrapper), undefined);
    assert.equal(docsBlock(feature), undefined);
    const state = EditorState.create({ doc });
    const edited = state.tr.insertText('Try ', 3).doc;
    assert.equal(
      serializeMarkdown(edited),
      source.replace('Something', 'Try Something')
    );
  }
});

test('custom props round-trip without changing how standard cards render', () => {
  const plain = '<Card title="Build" href="/guide" />';
  const base = 'https://example.org/guides/intro.mdx';
  for (const icon of [
    '"libraries"',
    '"platform"',
    '"locadex"',
    '{<Logo />}',
    '{custom()}',
  ]) {
    const source = plain.replace('title=', 'icon=' + icon + ' title=');
    const node = block(source);
    assert.deepEqual(docsBlock(node, base), docsBlock(block(plain), base));
    assert.equal(serializeMarkdown(node).trim(), source);
    assert.equal(editItem(node, 'New'), source.replace('Build', 'New'));
  }
  const cards = '<Cards>\n  ' + plain + '\n</Cards>';
  const custom = cards.replace('<Cards>', '<Cards hideArrows>');
  assert.deepEqual(docsBlock(block(custom)), docsBlock(block(cards)));
  assert.equal(serializeMarkdown(block(custom)), custom);
});

test('familiar group names do not impose a layout on unrelated JSX or prose', () => {
  for (const [tag, children] of [
    ['Cards', '<Product data={item} />'],
    ['Files', '<Entry path="/note" />'],
    ['Accordions', '<Section title="Help" />'],
    ['Cards', '<Card title="One" />\n\nA caption.'],
  ]) {
    const node = block('<' + tag + '>\n\n' + children + '\n\n</' + tag + '>');
    assert.equal(docsBlock(node), undefined);
    assert.ok(block(serializeMarkdown(node)).eq(node));
  }
});

test('relative destinations use the source document and keep their original JSX', () => {
  const base = 'https://example.org/guides/setup.mdx';
  const source = '<Card title="CLI" href="/docs/cli/quickstart" />';
  const card = block(source);
  // The host opens relative links, so cards keep them as written.
  assert.equal(docsBlock(card, base)?.href, '/docs/cli/quickstart');
  assert.equal(docsBlock(card)?.href, '/docs/cli/quickstart');
  assert.equal(serializeMarkdown(card).trim(), source);
  assert.equal(
    docsBlock(block('<Video src="./intro.mp4" />'), base)?.src,
    'https://example.org/guides/intro.mp4'
  );
  assert.equal(
    docsBlock(block('<Card title="Guide" href="//other.invalid/" />'), base)
      ?.href,
    undefined
  );
});

test('cards and videos ignore unsafe destinations', () => {
  const src = 'https://media.example.org/demo.mp4';
  assert.equal(docsBlock(block('<Video src="' + src + '" />'))?.src, src);
  for (const bad of [
    'javascript:alert(1)',
    '//attacker.invalid/x',
    'https://user:pass@example.org/',
    'data:text/html,Hello',
  ]) {
    assert.equal(
      docsBlock(block('<Card title="About" href="' + bad + '" />'))?.href,
      undefined
    );
    assert.equal(docsBlock(block('<Video src="' + bad + '" />')), undefined);
  }
  assert.equal(docsBlock(block('<Video src="/relative" />')), undefined);
  assert.equal(
    docsBlock(block('<Card title="About" href={getHref()} />'))?.href,
    undefined
  );
});

test('empty groups, unknown JSX and dynamic labels remain in the generic editor', () => {
  const cards = block('<Cards><Card title="One" /></Cards>');
  assert.equal(docsBlock(cards)?.kind, 'Cards');
  assert.equal(docsBlock(cards.copy()), undefined);
  for (const source of [
    '<AllLogoCards />',
    '<SupportedLocales />',
    '<Callout />',
    '<Card />',
    '<IntroFeature icon="libraries" />',
    '<Custom value={run()} />',
    '<Accordion title={label}>Body</Accordion>',
    '<div className="other">Body</div>',
    '<File {...file} />',
    '<Video src={getVideo()} />',
  ]) {
    const node = block(source);
    assert.equal(docsBlock(node), undefined);
    assert.equal(serializeMarkdown(node).trim(), source);
  }
});
