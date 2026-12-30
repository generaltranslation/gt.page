import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMarkdown } from '../src/editor/markdown.ts';
import { readProps } from '../src/editor/mdxProps.ts';

function component(source: string) {
  return parseMarkdown(source, 'mdx')!.child(0);
}

test('components read static strings, flags and numbers without parsing their children', () => {
  const block = component(
    '<Callout title="A &amp; B" type={"info"} compact open={false} columns={2}>\n\nBody\n\n</Callout>'
  );
  const props = readProps(block);
  assert.deepEqual(
    { ...props },
    {
      title: 'A & B',
      type: 'info',
      compact: true,
      open: false,
      columns: 2,
    }
  );
  assert.equal(readProps(block.copy()), props);
  assert.ok(Object.isFrozen(props));
  const span = component('See <VersionName version="v12" /> here.').child(1);
  assert.equal(readProps(span).version, 'v12');
});

test('computed values, nested JSX and non-scalar data stay inert', () => {
  const block = component(
    '<Card title="Read" icon={<Logo />} href={run()} active={isReady} options={{ slug: "hello" }} items={["one"]} limit={1e999} />'
  );
  assert.deepEqual({ ...readProps(block) }, { title: 'Read' });
});

test('ambiguous or malformed props cannot override the preview', () => {
  const duplicate = component(
    '<File name="one" title={compute()} name="two" title="Title" active />'
  );
  assert.deepEqual({ ...readProps(duplicate) }, { active: true });
  const spread = component('<File name="first" {...props} />');
  assert.deepEqual({ ...readProps(spread) }, {});
  for (const open of ['<File name={', '<Other name="wrong" />']) {
    const malformed = spread.type.create({ ...spread.attrs, open });
    assert.deepEqual({ ...readProps(malformed) }, {});
  }
});

test('props cannot inherit or inject prototype keys', () => {
  const node = component(
    '<Card __proto__="bad" constructor="bad" prototype="bad" title="Guide" />'
  );
  const props = readProps(node);
  assert.equal(Object.getPrototypeOf(props), null);
  assert.deepEqual({ ...props }, { title: 'Guide' });
});
