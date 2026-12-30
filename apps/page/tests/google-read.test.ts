import assert from 'node:assert/strict';
import test from 'node:test';
import { schema, type DocumentContent } from '../src/editor/schema.ts';
import { readGoogleDocument } from '../src/library/googleRead.ts';
import { googleErrors } from '../src/library/errors.ts';
import { project } from '../src/grading/document.ts';

function line(startIndex: number, value: string, attrs = {}) {
  const endIndex = startIndex + value.length + 1;
  return {
    startIndex,
    endIndex,
    paragraph: {
      elements: [{ startIndex, endIndex, textRun: { content: value + '\n' } }],
      ...attrs,
    },
  };
}

function tab(tabId: string, content: unknown[], extras = {}) {
  return {
    tabProperties: { tabId, title: tabId.toUpperCase() },
    documentTab: { body: { content }, ...extras },
  };
}

function read(content: unknown[], extras = {}) {
  const doc = readGoogleDocument({
    documentId: 'book',
    tabs: [tab('main', content, extras)],
  });
  return doc.tabs[0]!;
}

function marked(node: DocumentContent, type: string) {
  return (
    node.marks
      ?.filter((mark) => mark.type === type)
      .map((mark) => mark.attrs?.id) ?? []
  );
}

test('Google Docs tabs keep independent UTF-16 indices and native block styles', () => {
  const title = line(1, 'A🪶', { paragraphStyle: { namedStyleType: 'TITLE' } });
  const heading = line(5, 'Story', {
    paragraphStyle: { namedStyleType: 'HEADING_4' },
  });
  const result = readGoogleDocument({
    documentId: 'book',
    title: 'Notebook',
    revisionId: 'r1',
    tabs: [
      {
        ...tab('main', [
          { sectionBreak: {}, endIndex: 1 },
          title,
          heading,
          line(11, ''),
        ]),
        childTabs: [tab('child', [line(1, 'Draft')])],
      },
      tab('last', [line(1, 'End')]),
    ],
  });
  assert.equal(result.id, 'book');
  assert.equal(result.title, 'Notebook');
  assert.equal(result.revisionId, 'r1');
  assert.deepEqual(
    result.tabs.map(({ id, depth, title }) => [id, depth, title]),
    [
      ['main', 0, 'MAIN'],
      ['child', 1, 'CHILD'],
      ['last', 0, 'LAST'],
    ]
  );
  assert.deepEqual(result.tabs[0]!.paragraphs, [
    { start: 1, end: 5, inTable: false },
    { start: 5, end: 11, inTable: false },
    { start: 11, end: 12, inTable: false },
  ]);
  const doc = schema.nodeFromJSON(result.tabs[0]!.content);
  assert.deepEqual(
    doc.children.map((node) => node.type.name),
    ['title', 'heading', 'paragraph']
  );
  assert.equal(doc.child(1).attrs.level, 4);
  assert.equal(project(doc).text, 'A🪶\nStory');
  assert.equal(result.tabs[1]!.paragraphs[0]?.start, 1);
});

test('Google Docs keeps explicit point sizes and ignores unusable dimensions', () => {
  const dimensions = [
    { magnitude: 13.5, unit: 'PT' },
    { magnitude: '14', unit: 'PT' },
    { magnitude: 800, unit: 'PT' },
    { magnitude: 20, unit: 'PX' },
    undefined,
  ];
  const result = read(
    dimensions.map((fontSize, i) =>
      line(1 + 2 * i, 'x', {
        elements: [{ textRun: { content: 'x\n', textStyle: { fontSize } } }],
      })
    )
  );
  const doc = schema.nodeFromJSON(result.content);
  assert.deepEqual(
    doc.children.map(
      (p) => schema.marks.font_size.isInSet(p.child(0).marks)?.attrs.pt
    ),
    [13.5, undefined, undefined, undefined, undefined]
  );
});

test('Google Docs inline suggestions and overlapping anchors split runs on UTF-16 boundaries', () => {
  const result = readGoogleDocument({
    documentId: 'book',
    comments: [
      { anchorId: 'a', commentId: 'thread1' },
      { anchorId: 'a', commentId: 'thread2' },
    ],
    tabs: [
      tab(
        'main',
        [
          {
            startIndex: 1,
            endIndex: 9,
            paragraph: {
              elements: [
                {
                  startIndex: 1,
                  endIndex: 5,
                  textRun: {
                    content: 'A🦊B',
                    suggestedInsertionIds: ['i', 'nested'],
                    textStyle: {
                      bold: true,
                      link: { url: 'https://example.org' },
                    },
                  },
                },
                {
                  startIndex: 5,
                  endIndex: 9,
                  textRun: {
                    content: 'CDE\n',
                    suggestedDeletionIds: ['delete'],
                    textStyle: {
                      italic: true,
                      underline: true,
                      strikethrough: true,
                      link: { url: 'javascript:foo' },
                    },
                  },
                },
              ],
            },
          },
          line(9, 'Next'),
        ],
        {
          commentAnchors: {
            a: { ranges: [{ startIndex: 2, endIndex: 6 }] },
            b: { ranges: [{ startIndex: 4, endIndex: 7, tabId: 'main' }] },
            elsewhere: {
              ranges: [
                { startIndex: 1, endIndex: 11, segmentId: 'header' },
                { startIndex: 1, endIndex: 11, tabId: 'other' },
              ],
            },
          },
        }
      ),
    ],
  });
  const main = result.tabs[0]!;
  const runs = main.content.content![0]!.content!;
  assert.deepEqual(
    runs.map((node) => node.text),
    ['A', '🦊', 'B', 'C', 'D', 'E']
  );
  assert.deepEqual(marked(runs[0]!, 'google_insert'), ['i', 'nested']);
  assert.deepEqual(marked(runs[1]!, 'google_comment'), ['thread1', 'thread2']);
  assert.deepEqual(marked(runs[2]!, 'google_comment'), [
    'thread1',
    'thread2',
    'b',
  ]);
  assert.deepEqual(marked(runs[3]!, 'google_delete'), ['delete']);
  assert.deepEqual(marked(runs[4]!, 'google_comment'), ['b']);
  assert.deepEqual(
    runs[5]!.marks?.map((m) => m.type),
    ['em', 'underline', 'strike', 'google_delete']
  );
  assert.equal(
    runs[1]!.marks?.find((m) => m.type === 'link')?.attrs?.href,
    'https://example.org'
  );
  assert.ok(runs[1]!.marks?.some((m) => m.type === 'strong'));
  assert.ok(main.paragraphs[0]!.protected);
  assert.ok(!main.paragraphs[1]!.protected);
  assert.equal(
    project(schema.nodeFromJSON(main.content)).text,
    'A🦊BCDE\nNext'
  );
});

test('Google Docs lists nest inside items without changing the count of text blocks', () => {
  const item = (nestingLevel: number) => ({
    bullet: { nestingLevel, listId: 'steps' },
  });
  const main = read(
    [
      line(1, 'One', item(0)),
      line(5, 'Sub', item(1)),
      line(9, 'Two', item(0)),
      line(13, 'End'),
      line(17, 'Three', item(0)),
    ],
    {
      lists: {
        steps: {
          listProperties: {
            nestingLevels: [
              { glyphType: 'DECIMAL', startNumber: 4 },
              { glyphSymbol: '•' },
            ],
          },
        },
      },
    }
  );
  const doc = schema.nodeFromJSON(main.content);
  const list = doc.child(0);
  assert.equal(list.type.name, 'ordered_list');
  assert.equal(list.attrs.order, 4);
  assert.equal(list.childCount, 2);
  assert.equal(list.child(0).child(1).type.name, 'bullet_list');
  assert.equal(doc.child(2).attrs.order, 6);
  assert.deepEqual(
    main.paragraphs.map((range) => range.nestingLevel),
    [0, 1, 0, undefined, 0]
  );
  assert.equal(project(doc).text, 'One\nSub\nTwo\nEnd\nThree');
});

test('Google Docs table cells retain source coordinates, merged spans, and nested tables', () => {
  const table = (cells: object[]) => ({
    table: { tableRows: [{ tableCells: cells }] },
  });
  const main = read([
    table([
      {
        content: [line(4, 'X')],
        tableCellStyle: { columnSpan: 2, rowSpan: 2 },
      },
      { content: [table([{ content: [line(11, 'Y')] }])] },
    ]),
    line(20, 'outside'),
  ]);
  const doc = schema.nodeFromJSON(main.content);
  const cell = doc.child(0).child(0).child(0);
  assert.equal(cell.type.name, 'google_cell');
  assert.equal(cell.attrs.colspan, 2);
  assert.equal(cell.attrs.rowspan, 2);
  assert.deepEqual(
    main.paragraphs.map(({ start, inTable }) => [start, inTable]),
    [
      [4, true],
      [11, true],
      [20, false],
    ]
  );
  assert.equal(project(doc).text, 'X\nY\noutside');
});

test('Google Docs embedded content uses only Google-hosted image URLs, with labels for other atoms', () => {
  const src = 'https://lh3.googleusercontent.com/document-image';
  const image = (contentUri: string) => ({
    inlineObjectProperties: {
      embeddedObject: {
        description: 'A map',
        imageProperties: { contentUri },
        size: { width: { magnitude: 72, unit: 'PT' } },
      },
    },
  });
  const main = read(
    [
      {
        startIndex: 1,
        endIndex: 6,
        paragraph: {
          elements: [
            { inlineObjectElement: { inlineObjectId: 'map' } },
            { inlineObjectElement: { inlineObjectId: 'bad' } },
            { person: { personId: 'p', personProperties: { name: 'Ada' } } },
            {
              dropdown: { dropdownProperties: { displayValue: 'In progress' } },
            },
            { textRun: { content: '\n' } },
          ],
        },
      },
    ],
    {
      inlineObjects: {
        map: image(src),
        bad: image('https://googleusercontent.com.example.org/unsafe'),
      },
    }
  );
  const elements = main.content.content![0]!.content!;
  assert.deepEqual(
    elements.map((e) => e.type),
    ['google_image', 'google_object', 'google_object', 'google_object']
  );
  assert.equal(elements[0]!.attrs?.src, src);
  assert.equal(elements[0]!.attrs?.width, 96);
  assert.deepEqual(
    elements.slice(1).map((e) => e.attrs?.label),
    ['A map', 'Ada', 'In progress']
  );
  assert.doesNotMatch(JSON.stringify(main), /unsafe/);
  assert.ok(main.paragraphs[0]!.protected);
});

test('Google Docs protects malformed offsets, reference tables, soft breaks, and placeholders', () => {
  const main = read([
    { ...line(1, 'Hi'), endIndex: 7 },
    { tableOfContents: { content: [line(11, 'Title')] } },
    line(19, 'a\vb\uE907'),
    line(25, 'Safe'),
  ]);
  assert.deepEqual(
    main.paragraphs.map((p) => !!p.protected),
    [true, true, true, false]
  );
  assert.deepEqual(
    main.content.content![2]!.content?.map((node) => node.type),
    ['text', 'hard_break', 'text', 'google_object']
  );
  const legacy = readGoogleDocument({
    documentId: 'book',
    body: { content: [line(1, 'Legacy')] },
  });
  assert.equal(legacy.tabs[0]!.id, '');
  assert.equal(legacy.revisionId, undefined);
});

test('Google Docs rejects incomplete documents and duplicate tabs before display', () => {
  for (const item of [
    null,
    {},
    { documentId: 'book' },
    { documentId: 'book', tabs: [tab('x', []), tab('x', [])] },
    { documentId: 'book', body: { content: ['bad'] } },
  ])
    assert.throws(() => readGoogleDocument(item), {
      message: googleErrors.invalidDocument,
    });
});

test('Google Docs merged rows, preview revisions and overlapping source indices are safe to display', () => {
  const merged = {
    table: {
      tableRows: [
        {
          tableCells: [
            { tableCellStyle: { rowSpan: 2 }, content: [line(4, 'Cell')] },
          ],
        },
        { tableCells: [] },
      ],
    },
  };
  const preview = readGoogleDocument({
    documentId: 'book',
    revisionId: 'preview-only',
    suggestionsViewMode: 'PREVIEW_WITHOUT_SUGGESTIONS',
    tabs: [tab('main', [merged, line(13, 'End')])],
  });
  assert.equal(preview.revisionId, undefined);
  const doc = schema.nodeFromJSON(preview.tabs[0]!.content);
  assert.equal(doc.child(0).childCount, 2);
  assert.equal(project(doc).text, 'Cell\nEnd');
  const broken = read([line(1, 'First'), line(2, 'Second')]);
  assert.ok(broken.paragraphs.every((range) => range.protected));
});

test('page details stay outside the body index map and notes follow reference order', () => {
  const reference = (id: string, n: string) => ({
    footnoteReference: { footnoteId: id, footnoteNumber: n },
  });
  const body = line(1, 'Hi', {
    elements: [
      reference('b', '1'),
      reference('a', '2'),
      { textRun: { content: '\n' } },
    ],
  });
  const result = read([body, line(4, 'Edit this')], {
    headers: { h: { content: [line(0, 'Report')] } },
    footers: { f: { content: [line(0, 'Draft')] } },
    footnotes: {
      a: { content: [line(0, 'Later')] },
      b: { content: [line(0, 'Earlier')] },
    },
  });
  assert.equal(result.paragraphs.length, 2);
  assert.equal(result.paragraphs[1]?.start, 4);
  assert.deepEqual(
    result.details?.map((d) => [d.label, d.text]),
    [
      ['Header', 'Report'],
      ['Footnote 1', 'Earlier'],
      ['Footnote 2', 'Later'],
      ['Footer', 'Draft'],
    ]
  );
});

test('resolved threads leave no clickable highlight but retain protected anchor ranges', () => {
  const load = (open: boolean) =>
    readGoogleDocument({
      documentId: 'book',
      comments: [
        { anchorId: 'a', commentId: 'doco.closed', status: 'RESOLVED' },
        ...(open
          ? [{ anchorId: 'a', commentId: 'doco.open', status: 'OPEN' }]
          : []),
      ],
      tabs: [
        tab('main', [line(1, 'hello')], {
          commentAnchors: { a: { ranges: [{ startIndex: 1, endIndex: 6 }] } },
        }),
      ],
    }).tabs[0]!;
  const closed = load(false);
  assert.equal(closed.paragraphs[0]?.protected, true);
  assert.deepEqual(
    marked(closed.content.content![0]!.content![0]!, 'google_comment'),
    []
  );
  assert.deepEqual(
    marked(load(true).content.content![0]!.content![0]!, 'google_comment'),
    ['doco.open']
  );
});
