import assert from 'node:assert/strict';
import test from 'node:test';
import { baseKeymap, setBlockType } from 'prosemirror-commands';
import { history, undo } from 'prosemirror-history';
import {
  AllSelection,
  EditorState,
  NodeSelection,
  type Selection,
  TextSelection,
  type Transaction,
} from 'prosemirror-state';
import { schema } from '../src/editor/schema.ts';
import {
  bindSelectAll,
  replaceAllText,
  selectedImages,
  selectAllEvent,
} from '../src/editor/pageDocument.ts';
import { project } from '../src/grading/document.ts';

const page = schema.node('doc', null, [
  schema.node('title', null, schema.text('Field notes')),
  schema.node('heading', { level: 2 }, schema.text('Along the ridge')),
  schema.node('paragraph', null, schema.text('The snow is gone.')),
  schema.node('bullet_list', null, [
    schema.node('list_item', null, [
      schema.node('paragraph', null, schema.text('Who still uses the pass?')),
    ]),
  ]),
]);

test('a fresh document accepts body text immediately and Enter adds another paragraph', () => {
  let state = EditorState.create({ schema });
  assert.equal(state.doc.childCount, 1);
  assert.equal(state.selection.$from.parent.type, schema.nodes.paragraph);
  state = state.apply(state.tr.insertText('First line'));
  assert.ok(
    baseKeymap.Enter!(state, (tr) => {
      state = state.apply(tr);
    })
  );
  state = state.apply(state.tr.insertText('Second line'));
  assert.ok(
    state.doc.eq(
      schema.node('doc', null, [
        schema.node('paragraph', null, schema.text('First line')),
        schema.node('paragraph', null, schema.text('Second line')),
      ])
    )
  );
});

test('Title is a reversible text style anywhere in a document, and Enter returns to body text', () => {
  const lead = schema.node('paragraph', null, schema.text('For my family'));
  const text = schema.text('Field notes', [schema.mark('em')]);
  const doc = schema.node('doc', null, [
    lead,
    schema.node('paragraph', null, text),
  ]);
  let state = EditorState.create({ doc, selection: TextSelection.atEnd(doc) });
  const dispatch = (tr: Transaction) => {
    state = state.apply(tr);
  };
  assert.ok(setBlockType(schema.nodes.title)(state, dispatch));
  assert.ok(state.doc.child(0).eq(lead));
  assert.ok(state.doc.child(1).eq(schema.node('title', null, text)));
  assert.ok(baseKeymap.Enter!(state, dispatch));
  assert.equal(state.selection.$from.parent.type, schema.nodes.paragraph);
  assert.ok(baseKeymap.Backspace!(state, dispatch));
  assert.ok(setBlockType(schema.nodes.paragraph)(state, dispatch));
  assert.ok(state.doc.eq(doc));
});

test('select from the middle of the title through a list in either direction and undo in one step', () => {
  const end = TextSelection.atEnd(page).from;
  for (const [anchor, head] of [
    [2, end],
    [end, 2],
  ] as const) {
    const selection = TextSelection.create(page, anchor, head);
    const slice = selection.content().content;
    assert.equal(
      slice.textBetween(0, slice.size, '\n'),
      'ield notes\nAlong the ridge\nThe snow is gone.\nWho still uses the pass?'
    );
    const state = EditorState.create({
      doc: page,
      selection,
      plugins: [history()],
    });
    const deleted = state.apply(state.tr.deleteSelection());
    deleted.doc.check();
    assert.equal(deleted.doc.textContent, 'F');
    assert.equal(
      undo(deleted, (tr) => {
        const restored = deleted.apply(tr);
        assert.ok(restored.doc.eq(page));
        assert.ok(restored.selection.eq(selection));
      }),
      true
    );
  }
});

test('a range highlights only the images it crosses in either direction', () => {
  const title = schema.node('title', null, schema.text('Field notes'));
  const image = schema.node('image', { src: '/landscape.svg' });
  const lead = schema.text('See ');
  const paragraph = schema.node('paragraph', null, [
    lead,
    schema.node('google_image'),
    schema.text(' above.'),
  ]);
  const doc = schema.node('doc', null, [title, image, paragraph]);
  const block = title.nodeSize;
  const inline = block + image.nodeSize + 1 + lead.nodeSize;
  function highlights(selection: Selection) {
    return selectedImages(EditorState.create({ doc, selection }))
      .find()
      .map(({ from, to }) => [from, to]);
  }

  const first = [block, block + 1];
  const second = [inline, inline + 1];
  assert.deepEqual(highlights(TextSelection.create(doc, 3, inline)), [first]);
  assert.deepEqual(highlights(TextSelection.create(doc, inline, 3)), [first]);
  assert.deepEqual(highlights(TextSelection.create(doc, inline, inline + 1)), [
    second,
  ]);
  assert.deepEqual(highlights(new AllSelection(doc)), [first, second]);
  assert.deepEqual(highlights(TextSelection.create(doc, inline)), []);
  assert.deepEqual(highlights(TextSelection.create(doc, 1, 3)), []);
  assert.deepEqual(highlights(NodeSelection.create(doc, block)), []);
});

test('workspace Select All goes to the visible document and respects local shortcuts', () => {
  let inField = false;
  const doc = Object.assign(new EventTarget(), {
    activeElement: { closest: () => (inField ? {} : null) },
  });
  const element = (hidden: boolean) =>
    ({
      ownerDocument: doc,
      closest: () => (hidden ? {} : null),
    }) as unknown as HTMLElement;
  const unbindDraft = bindSelectAll(element(true), () => {
    assert.fail('selected the draft behind the preview');
  });
  let selections = 0;
  const unbindPreview = bindSelectAll(element(false), () => selections++);
  function press(keys: KeyboardEventInit) {
    const event = Object.assign(new Event('keydown', { cancelable: true }), {
      key: 'a',
      metaKey: false,
      ctrlKey: false,
      ...keys,
    });
    doc.dispatchEvent(event);
    return event.defaultPrevented;
  }
  assert.ok(press({ metaKey: true }));
  assert.ok(press({ ctrlKey: true, key: 'A' }));
  assert.equal(selections, 2);

  inField = true;
  assert.ok(!press({ metaKey: true }));
  inField = false;
  assert.ok(!press({}));
  assert.ok(!press({ metaKey: true, key: 'c' }));
  assert.ok(!press({ metaKey: true, shiftKey: true }));
  assert.ok(!press({ ctrlKey: true, altKey: true }));
  assert.ok(!press({ metaKey: true, isComposing: true }));
  assert.equal(selections, 2);

  doc.dispatchEvent(new Event(selectAllEvent));
  assert.equal(selections, 3);
  unbindPreview();
  assert.ok(!press({ metaKey: true }));
  doc.dispatchEvent(new Event(selectAllEvent));
  assert.equal(selections, 3);
  unbindDraft();
});

test('Select All and delete resets a titled document to one empty paragraph', () => {
  const state = EditorState.create({
    doc: page,
    selection: new AllSelection(page),
  });
  const empty = state.apply(state.tr.deleteSelection());
  empty.doc.check();
  assert.ok(empty.doc.eq(schema.node('doc', null, schema.node('paragraph'))));
  assert.equal(empty.selection.from, 1);
});

test('typing after Select All replaces the document with body text and undoes in one step', () => {
  const untitled = schema.node('doc', null, page.children.slice(1));
  for (const doc of [page, untitled]) {
    const state = EditorState.create({
      doc,
      selection: new AllSelection(doc),
      plugins: [history()],
    });
    const first = state.apply(state.tr.insertText('H'));
    assert.equal(first.selection.$from.parent.type, schema.nodes.paragraph);
    const typed = first.apply(first.tr.insertText('ello'));
    const paragraph = schema.node('paragraph', null, schema.text('Hello'));
    assert.ok(typed.doc.eq(schema.node('doc', null, paragraph)));
    assert.ok(
      undo(typed, (tr) => {
        const restored = typed.apply(tr);
        assert.ok(restored.doc.eq(doc));
        assert.ok(restored.selection.eq(state.selection));
      })
    );
  }
});

test('direct text input after Select All starts a paragraph without intercepting composition', () => {
  const view = {
    state: EditorState.create({ doc: page, selection: new AllSelection(page) }),
    dispatch(tr: Transaction) {
      view.state = view.state.apply(tr);
    },
  };
  const input = (isComposing: boolean) =>
    Object.assign(new Event('beforeinput', { cancelable: true }), {
      inputType: 'insertText',
      data: 'Fresh 🌲',
      isComposing,
    }) as InputEvent;
  const composing = input(true);
  assert.equal(replaceAllText(view, composing), false);
  assert.ok(!composing.defaultPrevented);
  const text = input(false);
  assert.ok(replaceAllText(view, text));
  assert.ok(text.defaultPrevented);
  assert.ok(
    view.state.doc.eq(
      schema.node(
        'doc',
        null,
        schema.node('paragraph', null, schema.text('Fresh 🌲'))
      )
    )
  );
  assert.equal(replaceAllText(view, input(false)), false);
});

test('typing over a backwards selection joins the title prefix and formatted body suffix', () => {
  const suffix = schema.text('snow', [schema.mark('strong')]);
  const title = schema.node('title', null, schema.text('Old title'));
  const doc = schema.node('doc', null, [
    title,
    schema.node('paragraph', null, [schema.text('First '), suffix]),
  ]);
  const selection = TextSelection.create(
    doc,
    title.nodeSize + 1 + 'First '.length,
    1 + 'Old '.length
  );
  const state = EditorState.create({ doc, selection });
  const first = state.apply(state.tr.insertText('🌲'));
  const typed = first.apply(first.tr.insertText(' trail'));
  const joined = schema.node('title', null, [
    schema.text('Old 🌲 trail'),
    suffix,
  ]);
  assert.ok(typed.doc.eq(schema.node('doc', null, joined)));
});

test('grading follows paragraph and title order with UTF-16 offsets', () => {
  const doc = schema.node('doc', null, [
    schema.node('paragraph', null, schema.text('🌲 Intro')),
    ...page.children,
  ]);
  const { text, runs } = project(doc);
  assert.equal(
    text,
    '🌲 Intro\nField notes\nAlong the ridge\nThe snow is gone.\nWho still uses the pass?'
  );
  for (const { pos, start } of runs) {
    const line: string = text.slice(start).split('\n')[0]!;
    assert.equal(doc.textBetween(pos, pos + line.length), line);
  }
});
