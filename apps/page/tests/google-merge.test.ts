import assert from 'node:assert/strict';
import test from 'node:test';
import { schema, type DocumentContent } from '../src/editor/schema.ts';
import { mergeGoogleContent } from '../src/library/googleMerge.ts';

function text(value: string, ...marks: string[]): DocumentContent {
  return { type: 'text', text: value, marks: marks.map((type) => ({ type })) };
}
function paragraph(...content: DocumentContent[]) {
  return { type: 'paragraph', content };
}
function line(value: string) {
  return paragraph(...(value ? [text(value)] : []));
}
function merge(base: string, local: string, remote: string) {
  const result = mergeGoogleContent(line(base), line(local), line(remote));
  assert.ok(result && result !== 'target');
  return schema.nodeFromJSON(result).textContent;
}

test('same paragraph edits preserve insertions at separate offsets and in the same gap', () => {
  assert.equal(
    merge('The cat sleeps.', 'The gray cat sleeps.', 'The cat sleeps quietly.'),
    'The gray cat sleeps quietly.'
  );
  assert.equal(merge('One two', 'One and two', 'One or two'), 'One or and two');
  assert.equal(merge('', 'mine', 'theirs'), 'theirsmine');
  assert.equal(
    merge('🐈 sleeps', '🐈 sleeps 🌙', 'My 🐈 sleeps'),
    'My 🐈 sleeps 🌙'
  );
  assert.equal(merge('Title', 'Title!', 'Title!'), 'Title!');
});
test('simultaneous deletes apply once and preserve inserted text inside the deleted range', () => {
  assert.equal(merge('abcdef', 'aef', 'abf'), 'af');
  assert.equal(merge('abcde', 'ae', 'abcQde'), 'aQe');
  assert.equal(merge('abcde', 'abXde', 'abcdY'), 'abXdY');
  assert.equal(merge('abcde', 'abXde', 'aZcde'), 'aZXde');
  assert.equal(merge('abcde', '', 'abcde!'), '!');
});
test('independent marks combine and inserted text keeps the author’s formatting', () => {
  const base = line('ABC');
  const mine = paragraph(
    text('A'),
    text('B', 'strong'),
    text('C'),
    text('!', 'underline')
  );
  const theirs = paragraph(text('A', 'strike'), text('BC', 'em'));
  const combined = mergeGoogleContent(base, mine, theirs);
  const expected = paragraph(
    text('A', 'strike'),
    text('B', 'em', 'strong'),
    text('C', 'em'),
    text('!', 'underline')
  );
  assert.ok(combined && combined !== 'target');
  assert.ok(schema.nodeFromJSON(combined).eq(schema.nodeFromJSON(expected)));
});
test('competing word rewrites use Google revision history and unknown write outcomes are not echoed', () => {
  assert.equal(
    mergeGoogleContent(line('red'), line('green'), line('blue')),
    'target'
  );
  assert.equal(
    mergeGoogleContent(line('AB'), line('AB!'), line('AB!!'), true),
    undefined
  );
});
test('nested paragraphs merge only inside matching list and table structures', () => {
  for (const containers of [
    ['bullet_list', 'list_item'],
    ['google_table', 'google_row', 'google_cell'],
  ]) {
    const nest = (value: string) =>
      containers.reduceRight<DocumentContent>(
        (node, type) => ({ type, content: [node] }),
        line(value)
      );
    const merged = mergeGoogleContent(
      nest('middle'),
      nest('left middle'),
      nest('middle right')
    );
    assert.ok(merged && merged !== 'target');
    assert.equal(schema.nodeFromJSON(merged).textContent, 'left middle right');
    assert.equal(
      mergeGoogleContent(nest('A'), nest('AB'), line('ABC')),
      undefined
    );
  }
});
test('annotations and inline objects cannot become editable through a merge', () => {
  const marked = paragraph({
    type: 'text',
    text: 'AB',
    marks: [{ type: 'google_comment', attrs: { id: 'thread' } }],
  });
  const embedded = paragraph(text('A'), {
    type: 'google_object',
    attrs: { id: 'obj', label: 'object' },
  });
  for (const incoming of [marked, embedded])
    assert.equal(
      mergeGoogleContent(line('A'), line('AC'), incoming),
      undefined
    );
});
