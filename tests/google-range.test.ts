import assert from 'node:assert/strict';
import test from 'node:test';
import { EditorState, TextSelection } from 'prosemirror-state';
import { commentSelection } from '../src/editor/linked.ts';
import { schema } from '../src/editor/schema.ts';
import { googleCommentRange } from '../src/library/googleRange.ts';
import { readGoogleDocument } from '../src/library/googleRead.ts';
import type { GoogleTab } from '../src/library/googleTypes.ts';

function read(content: unknown[], commentAnchors = {}) {
  return readGoogleDocument({
    documentId: 'doc',
    tabs: [
      {
        tabProperties: { tabId: 'tab' },
        documentTab: { body: { content }, commentAnchors },
      },
    ],
  }).tabs[0]!;
}

function line(startIndex: number, value: string, details = {}) {
  return {
    startIndex,
    endIndex: startIndex + value.length + 1,
    paragraph: {
      elements: [{ textRun: { content: value + '\n' } }],
      ...details,
    },
  };
}

function selected(tab: GoogleTab, from: number, to: number) {
  const doc = schema.nodeFromJSON(tab.content);
  const selection = TextSelection.create(doc, from, to);
  const current = commentSelection(EditorState.create({ doc, selection }));
  assert.ok(current);
  return googleCommentRange(tab, current);
}

test('the second occurrence inside a nested list keeps its UTF-16 range across marks and existing comments', () => {
  const tab = read(
    [
      line(1, 'First'),
      line(7, 'same', { bullet: { listId: 'list' } }),
      line(12, '🦊 same same', {
        bullet: { listId: 'list', nestingLevel: 1 },
        elements: [
          { textRun: { content: '🦊 same sa' } },
          { textRun: { content: 'me\n', textStyle: { bold: true } } },
        ],
      }),
    ],
    { anchor: { ranges: [{ startIndex: 19, endIndex: 21 }] } }
  );
  assert.equal(tab.paragraphs[2]?.protected, true);
  assert.deepEqual(selected(tab, 26, 30), {
    tabId: 'tab',
    startIndex: 20,
    endIndex: 24,
  });
});

test('exact whitespace, hard breaks and empty paragraphs count once each in Docs', () => {
  const tab = read([line(1, 'A\v B'), line(6, ''), line(7, 'C ')]);
  assert.deepEqual(selected(tab, 1, 11), {
    tabId: 'tab',
    startIndex: 1,
    endIndex: 9,
  });
  assert.deepEqual(selected(tab, 3, 5), {
    tabId: 'tab',
    startIndex: 3,
    endIndex: 5,
  });
});

test('a comment can span paragraphs in one table cell but cannot cross cells', () => {
  const tab = read([
    {
      table: {
        tableRows: [
          {
            tableCells: [
              { content: [line(8, 'One'), line(12, 'Two')] },
              { content: [line(16, 'Two')] },
            ],
          },
        ],
      },
    },
  ]);
  assert.deepEqual(selected(tab, 4, 12), {
    tabId: 'tab',
    startIndex: 8,
    endIndex: 15,
  });
  assert.deepEqual(selected(tab, 16, 19), {
    tabId: 'tab',
    startIndex: 16,
    endIndex: 19,
  });
  assert.equal(selected(tab, 9, 19), undefined);
});

test('invalid positions, stale quotes and split emoji cannot produce a range', () => {
  const tab = read([line(1, 'A🦊B')]);
  for (const selection of [
    { from: 1, to: 2, quote: 'B' },
    { from: 2, to: 3, quote: '\uD83E' },
    { from: 1, to: 1, quote: '' },
    { from: 0, to: 2, quote: 'A' },
    { from: 1, to: 9, quote: 'A🦊B' },
    { from: 1, to: 2.5, quote: 'A' },
  ])
    assert.equal(googleCommentRange(tab, selection), undefined);
});

test('refuse gaps, overlapping ranges and bad run indices even when the quote still matches', () => {
  const gap = read([line(1, 'A'), line(7, 'B')]);
  assert.equal(selected(gap, 1, 5), undefined);
  const overlap = read([line(1, 'abc'), line(2, 'def')]);
  assert.equal(selected(overlap, 1, 4), undefined);
  const broken = read([
    line(1, 'abc', {
      elements: [
        { textRun: { content: 'a' }, endIndex: 3 },
        { textRun: { content: 'bc\n' } },
      ],
    }),
  ]);
  assert.equal(selected(broken, 1, 4), undefined);
  const object = read([line(1, 'a\uE907b')]);
  assert.equal(selected(object, 3, 4), undefined);
});
