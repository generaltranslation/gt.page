import assert from 'node:assert/strict';
import test from 'node:test';
import { makeDocument } from '../src/library/documents.ts';
import { sameDraft, versionPreview } from '../src/library/versions.ts';

function draft(title: string, ...blocks: [type: string, text: string][]) {
  const doc = makeDocument('');
  return {
    ...doc,
    title,
    content: {
      type: 'doc',
      content: blocks.map(([type, text]) => ({
        type,
        content: text ? [{ type: 'text', text }] : [],
      })),
    },
  } as typeof doc;
}

test('a version preview leaves out a repeated title and a shared name', () => {
  const doc = draft('', ['title', 'Field notes'], ['paragraph', 'The snow.']);
  assert.equal(versionPreview(doc, doc), 'The snow.');
  const renamed = { ...doc, title: 'Spring' };
  assert.equal(versionPreview(doc, renamed), 'Field notes · The snow.');
});

test('a version preview keeps an opening sentence that supplies the name', () => {
  const text = 'The snow is gone from the south face.';
  const doc = draft('', ['paragraph', text]);
  assert.equal(versionPreview(doc, doc), text);
});

test('a version with only a title or no text still has a preview', () => {
  const titled = draft('', ['title', 'Field notes']);
  assert.equal(versionPreview(titled, titled), 'Field notes');
  const empty = draft('', ['paragraph', '']);
  assert.equal(versionPreview(empty, empty), 'Untitled');
});

test('a version preview starts where the text differs from the draft', () => {
  const title: [string, string] = ['title', 'Field notes'];
  const current = draft(
    'Spring',
    title,
    ['paragraph', 'The snow.'],
    ['paragraph', 'We set out early. The ridge was clear.']
  );
  const edited = draft(
    'Spring',
    title,
    ['paragraph', 'The snow.'],
    ['paragraph', 'We set out early. The ridge was hidden.'],
    ['paragraph', 'We turned back.']
  );
  assert.equal(
    versionPreview(edited, current),
    '…The ridge was hidden. We turned back.'
  );
  // The unchanged heading must not follow a different name.
  assert.equal(
    versionPreview({ ...edited, title: 'Winter' }, current),
    'Winter · …The ridge was hidden. We turned back.'
  );
});

test('a version the draft has only added to shows where it ended', () => {
  const start = draft('Spring', ['paragraph', 'One. Two.']);
  const more = draft('Spring', ['paragraph', 'One. Two. Three.']);
  const longer = draft(
    'Spring',
    ['paragraph', 'One. Two. Three.'],
    ['paragraph', 'Four.']
  );
  assert.equal(versionPreview(start, longer), '…Two.');
  assert.equal(versionPreview(more, longer), '…Three.');
  assert.equal(versionPreview(longer, longer), 'One. Two. Three. Four.');
});

test('only a changed title or text makes a draft different', () => {
  const doc = draft('Notes', ['paragraph', 'One']);
  assert.ok(sameDraft(structuredClone(doc), { ...doc, updatedAt: 1 }));
  assert.ok(!sameDraft(doc, { ...doc, title: 'Other' }));
  assert.ok(
    !sameDraft(doc, {
      ...doc,
      content: draft('', ['paragraph', 'Two']).content,
    })
  );
});
