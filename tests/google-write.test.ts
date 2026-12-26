import assert from 'node:assert/strict';
import test from 'node:test';
import { type DocumentContent } from '../src/editor/schema.ts';
import { readGoogleDocument } from '../src/library/googleRead.ts';
import type { GoogleTab } from '../src/library/googleTypes.ts';
import { googleRequests } from '../src/library/googleWrite.ts';
import { libraryErrors } from '../src/library/messages.en-US.ts';

const tabId = 't.writing';
const text = (value: string, ...marks: string[]) => ({
  type: 'text',
  text: value,
  marks: marks.map((type) => ({ type })),
});
const p = (...content: DocumentContent[]) => ({ type: 'paragraph', content });
const doc = (...content: DocumentContent[]) => ({ type: 'doc', content });
const range = (startIndex: number, endIndex: number) => ({
  tabId,
  startIndex,
  endIndex,
});
function source(...values: string[]): GoogleTab {
  let offset = 1;
  const content = values.map((value) => {
    const startIndex = offset;
    offset += value.length + 1;
    return {
      ...range(startIndex, offset),
      paragraph: { elements: [{ textRun: { content: value + '\n' } }] },
    };
  });
  return readGoogleDocument({
    documentId: 'abc',
    title: 'Story',
    tabs: [
      {
        tabProperties: { tabId },
        documentTab: { body: { content } },
      },
    ],
  }).tabs[0]!;
}
const rejected = { message: libraryErrors.googleUnsupportedEdit };

test('minimal UTF-16 text patches use original indices, last paragraph first', () => {
  const base = source('Tea 🌳', 'Leave this intact.', 'A 🍊!');
  assert.deepEqual(googleRequests(base, base.content), []);
  const after = doc(
    p(text('Tea 🍵')),
    p(text('Leave this intact.')),
    p(text('A 🍊?!'))
  );
  const edits = googleRequests(base, after).filter(
    (r) => !('updateTextStyle' in r)
  );
  const index = base.paragraphs[2]!.start + 'A 🍊'.length;
  assert.deepEqual(edits, [
    { insertText: { location: { tabId, index }, text: '?' } },
    { deleteContentRange: { range: range(5, 7) } },
    { insertText: { location: { tabId, index: 5 }, text: '🍵' } },
  ]);
});

test('separate replacements retain the middle of a paragraph and its formatting', () => {
  const base = source('a long middle z');
  const requests = googleRequests(base, doc(p(text('b long middle y'))));
  assert.deepEqual(
    requests.filter((r) => 'deleteContentRange' in r),
    [
      { deleteContentRange: { range: range(15, 16) } },
      { deleteContentRange: { range: range(1, 2) } },
    ]
  );
});

test('updates only changed formatting fields and supports selected headings', () => {
  const base = source('An apple');
  const after = doc({
    type: 'heading',
    attrs: { level: 2 },
    content: [
      text('An '),
      text('apple', 'strong', 'em', 'underline', 'strike'),
    ],
  });
  assert.deepEqual(googleRequests(base, after), [
    {
      updateParagraphStyle: {
        range: range(1, 9),
        paragraphStyle: { namedStyleType: 'HEADING_2' },
        fields: 'namedStyleType',
      },
    },
    {
      updateTextStyle: {
        range: range(4, 9),
        textStyle: {
          bold: true,
          italic: true,
          underline: true,
          strikethrough: true,
        },
        fields: 'bold,italic,underline,strikethrough',
      },
    },
  ]);
  const reverse = googleRequests({ ...base, content: after }, base.content);
  assert.deepEqual(reverse[1], {
    updateTextStyle: {
      range: range(4, 9),
      textStyle: {
        bold: false,
        italic: false,
        underline: false,
        strikethrough: false,
      },
      fields: 'bold,italic,underline,strikethrough',
    },
  });
});

test('font size changes only the requested UTF-16 range and clears back to inherited size', () => {
  const base = source('A🍎!');
  const sized = {
    ...text('🍎'),
    marks: [{ type: 'font_size', attrs: { pt: 15.5 } }],
  };
  const content = doc(p(text('A'), sized, text('!')));
  const size = (start: number, end: number, textStyle: object) => ({
    updateTextStyle: {
      range: range(start, end),
      textStyle,
      fields: 'fontSize',
    },
  });
  const value = { fontSize: { magnitude: 15.5, unit: 'PT' } };
  assert.deepEqual(googleRequests(base, content), [size(2, 4, value)]);
  assert.deepEqual(googleRequests({ ...base, content }, base.content), [
    size(2, 4, {}),
  ]);
  assert.deepEqual(googleRequests({ ...base, content }, content), []);
  const insert = { insertText: { location: { tabId, index: 4 }, text: '?' } };
  assert.deepEqual(
    googleRequests({ ...base, content }, doc(p(text('A'), sized, text('?!')))),
    [insert, size(4, 5, {})]
  );
  assert.deepEqual(
    googleRequests(
      { ...base, content },
      doc(p(text('A'), { ...sized, text: '🍎?' }, text('!')))
    ),
    [insert, size(4, 5, value)]
  );
});

test('links use safe URLs and removing them clears only the selected range', () => {
  const base = source('Link');
  const linked = (href: string) =>
    doc(p({ ...text('Link'), marks: [{ type: 'link', attrs: { href } }] }));
  const after = linked('https://example.com');
  const [request] = googleRequests(base, after);
  assert.ok(request && 'updateTextStyle' in request);
  assert.match(
    JSON.stringify(request.updateTextStyle),
    /"link":\{"url":"https:\/\/example.com"\}/
  );
  const [clear] = googleRequests({ ...base, content: after }, base.content);
  assert.deepEqual(clear, {
    updateTextStyle: {
      range: range(1, 5),
      textStyle: {
        bold: false,
        italic: false,
        underline: false,
        strikethrough: false,
      },
      fields: 'bold,italic,underline,strikethrough,link',
    },
  });
  assert.throws(
    () => googleRequests(base, linked('javascript:alert(1)')),
    rejected
  );
});

test('split, join, append and delete without removing a final newline', () => {
  assert.deepEqual(
    googleRequests(source('ABC'), doc(p(text('AB')), p(text('C')))),
    [{ insertText: { location: { tabId, index: 3 }, text: '\n' } }]
  );
  assert.deepEqual(googleRequests(source('AB', 'C'), doc(p(text('ABC')))), [
    { deleteContentRange: { range: range(3, 4) } },
  ]);
  const blank = p();
  assert.deepEqual(googleRequests(source('AB'), doc(p(text('AB')), blank)), [
    { insertText: { location: { tabId, index: 3 }, text: '\n' } },
  ]);
  assert.deepEqual(googleRequests(source('AB', 'C'), doc(p(text('AB')))), [
    { deleteContentRange: { range: range(3, 5) } },
  ]);
  assert.deepEqual(googleRequests(source('AB'), doc(blank)), [
    { deleteContentRange: { range: range(1, 3) } },
  ]);
});

function list(order: number, ...lines: string[]) {
  return {
    type: 'ordered_list',
    attrs: { order },
    content: lines.map((value) => ({
      type: 'list_item',
      content: [p(text(value))],
    })),
  };
}
test('create numbered lists in reading order and preserve custom numbering', () => {
  const base = source('a', 'b');
  const numbered = doc(list(1, 'a', 'b'));
  assert.deepEqual(
    googleRequests(base, numbered),
    [1, 3].map((i) => ({
      createParagraphBullets: {
        range: range(i, i + 1),
        bulletPreset: 'NUMBERED_DECIMAL_ALPHA_ROMAN',
      },
    }))
  );
  const existing = { ...base, content: doc(list(4, 'a', 'b')) };
  assert.throws(() => googleRequests(existing, numbered), rejected);
  assert.deepEqual(googleRequests(existing, doc(list(4, 'a', 'b!')))[0], {
    insertText: { location: { tabId, index: 4 }, text: '!' },
  });
  assert.equal(
    googleRequests(existing, base.content).filter(
      (r) => 'deleteParagraphBullets' in r
    ).length,
    2
  );
});

test('table cells and surrounding prose use original Docs indices, preserving protected content', () => {
  const atom = p({ type: 'google_image', attrs: { id: 'g' } });
  const locked = p({
    ...text('hi'),
    marks: [{ type: 'google_insert', attrs: { id: 's' } }],
  });
  const table = (value: string) => ({
    type: 'google_table',
    content: [
      {
        type: 'google_row',
        content: [{ type: 'google_cell', content: [p(text(value))] }],
      },
    ],
  });
  const base = {
    ...source('A', 'B', 'C', 'D', 'E'),
    content: doc(p(text('A')), atom, table('B'), locked, p(text('C'))),
    paragraphs: [
      { start: 1, end: 3, inTable: false },
      { start: 3, end: 5, inTable: false, protected: true },
      { start: 10, end: 12, inTable: true },
      { start: 16, end: 19, inTable: false, protected: true },
      { start: 19, end: 21, inTable: false },
    ],
  };
  const after = doc(p(text('A!')), atom, table('B!'), locked, p(text('C!')));
  assert.deepEqual(
    googleRequests(base, after).filter((r) => 'insertText' in r),
    [20, 11, 2].map((index) => ({
      insertText: { location: { tabId, index }, text: '!' },
    }))
  );
  assert.throws(
    () =>
      googleRequests(
        base,
        doc(p(text('A')), atom, table('B'), p(text('hi')), p(text('C')))
      ),
    rejected
  );
  assert.throws(
    () => googleRequests(base, doc(p(text('A')), atom, locked, p(text('C')))),
    rejected
  );
  assert.throws(
    () =>
      googleRequests(base, doc(p(text('A')), table('B'), locked, p(text('C')))),
    rejected
  );
});

test('fail closed on unsupported edits, invalid ranges, and text Docs silently strips', () => {
  const base = source('a');
  for (const next of [
    doc(p(text('a', 'code'))),
    doc(p(text('a'), { type: 'hard_break' })),
    doc({ type: 'horizontal_rule' }),
    doc({ type: 'blockquote', content: [p(text('a'))] }),
    doc(p(text('x\uE000'))),
    doc(p(text('x\u0001'))),
    doc(p(text('x\uD800'))),
  ])
    assert.throws(() => googleRequests(base, next), rejected);
  for (const paragraphs of [
    [],
    [{ start: 1, end: 10, inTable: false }],
    [{ start: 1, end: 3, inTable: false, protected: true }],
  ]) {
    assert.throws(
      () => googleRequests({ ...base, paragraphs }, doc(p(text('b')))),
      rejected
    );
  }
});
