import assert from 'node:assert/strict';
import test from 'node:test';
import { grade } from 'gt-grader';
import { EditorState, type Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { schema } from '../src/editor/schema.ts';
import {
  project,
  readSettings,
  type Report,
  type Request,
  type Settings,
} from '../src/grading/document.ts';
import { analyze } from '../src/grading/analyze.ts';
import { createGradingPlugin, updateGrading } from '../src/grading/index.ts';

const settings: Settings = { target: 'NORMAL', disabled: [] };

test('keep the reading target and disabled checks from older writing settings', () => {
  const saved = {
    target: 'ACCESSIBLE',
    disabled: ['custom', 'adverb'],
    rules: [
      { id: '1', phrase: 'check in', replacement: 'arrive', message: '' },
    ],
  };
  assert.deepEqual(readSettings(saved), {
    target: 'ACCESSIBLE',
    disabled: ['adverb'],
  });
  assert.equal(readSettings({ ...saved, disabled: [1] }), undefined);
  assert.equal(readSettings({ ...saved, target: 'unknown' }), undefined);
});

test('a title alone receives the same grade and suggestions as the same paragraph', () => {
  const text = schema.text(
    'The committee quickly recommended postponing the implementation of the development plan.'
  );
  function report(type: 'title' | 'paragraph') {
    const doc = schema.node('doc', null, schema.node(type, null, text));
    return analyze({ snapshot: project(doc), settings });
  }
  const title = report('title');
  assert.ok(title.score > 0);
  assert.ok(title.issues.some(({ text }) => text === 'quickly'));
  assert.deepEqual(title, report('paragraph'));
});

test('grade the title and body as separate lines and highlight matches in both', () => {
  const title =
    '🌲 The committee quickly recommended postponing the implementation of the development plan';
  const body = 'We quickly left.';
  const page = schema.node('doc', null, [
    schema.node('title', null, schema.text(title)),
    schema.node('paragraph', null, schema.text(body)),
  ]);
  const report = analyze({ snapshot: project(page), settings });
  assert.equal(report.score, grade(title + '\n' + body).score);
  assert.equal(report.sentences, 2);
  const adverbs = report.issues.filter((issue) => issue.type === 'adverb');
  assert.deepEqual(
    adverbs.map(({ from, to }) => page.textBetween(from, to)),
    ['quickly', 'quickly']
  );
  assert.equal(page.resolve(adverbs[0]!.from).parent.type, schema.nodes.title);
  assert.equal(
    page.resolve(adverbs[1]!.from).parent.type,
    schema.nodes.paragraph
  );
});

test('map UTF-16 text through marks, hard breaks, empty blocks and nested blocks', () => {
  const doc = schema.node('doc', null, [
    schema.node('paragraph', null, [
      schema.text('👋 Cafe\u0301 wa'),
      schema.text('s', [schema.mark('strong')]),
      schema.text(' reviewed'),
      schema.node('hard_break'),
      schema.text('was'),
    ]),
    schema.node('paragraph'),
    schema.node('blockquote', null, [
      schema.node('paragraph', null, schema.text('reviewed. It was reviewed.')),
    ]),
  ]);
  const snapshot = project(doc);
  const report = analyze({ snapshot, settings });
  assert.equal(
    snapshot.text,
    '👋 Cafe\u0301 was reviewed\nwas\nreviewed. It was reviewed.'
  );
  for (const issue of report.issues) {
    assert.equal(doc.textBetween(issue.from, issue.to), issue.text);
  }
  const passive = report.issues.filter((i) => i.type === 'passive');
  assert.deepEqual(
    passive.map((i) => i.text),
    ['was reviewed', 'was reviewed']
  );
  assert.equal(passive[0]?.from, 1 + '👋 Cafe\u0301 '.length);
});

test('preserve overlapping findings, and change checks without changing the score', () => {
  const text =
    'The report was quickly reviewed by the committee.\n' +
    'The details were discussed by members of the committee over several months.';
  const snapshot = { text, runs: [{ start: 0, pos: 1 }] };
  const before = analyze({ snapshot, settings });
  const after = analyze({
    snapshot,
    settings: { ...settings, target: 'ACCESSIBLE', disabled: ['adverb'] },
  });
  assert.deepEqual(
    before.issues.slice(0, 2).map((i) => i.text),
    ['was quickly reviewed', 'quickly']
  );
  assert.equal(before.score, after.score);
  assert.equal(
    before.issues.some((i) => i.type === 'hard'),
    false
  );
  assert.equal(
    after.issues.some((i) => i.type === 'hard'),
    true
  );
  assert.equal(
    after.issues.some((i) => i.type === 'adverb'),
    false
  );
});

test('discard stale worker responses, coalesce typing, and remap decorations during edits', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const reports: Report[] = [];
  const jobs: Request[] = [];
  class FakeWorker {
    postMessage(job: Request) {
      jobs.push(job);
    }
    onmessage!: (event: { data: Report }) => void;
    respond() {
      this.onmessage({ data: analyze(jobs.shift()!) });
    }
    terminate() {}
  }
  const worker = new FakeWorker();
  const previous = globalThis.Worker;
  Object.defineProperty(globalThis, 'Worker', {
    value: function () {
      return worker;
    },
    configurable: true,
  });
  t.after(() => {
    if (previous)
      Object.defineProperty(globalThis, 'Worker', { value: previous });
    else Reflect.deleteProperty(globalThis, 'Worker');
  });

  const plugin = createGradingPlugin(settings, (report) =>
    reports.push(report)
  );
  const view = {
    state: EditorState.create({
      doc: schema.nodes.doc.createAndFill()!,
      plugins: [plugin],
    }),
    dispatch(tr: Transaction) {
      const prev = view.state;
      view.state = prev.apply(tr);
      mounted.update?.(view, prev);
    },
  } as EditorView;
  const mounted = plugin.spec.view!(view);
  t.after(() => mounted.destroy?.());
  t.mock.timers.tick(0);
  view.dispatch(view.state.tr.insertText('We '));
  view.dispatch(view.state.tr.insertText('quickly left.'));
  t.mock.timers.tick(200);
  assert.equal(jobs.length, 1);
  worker.respond();
  assert.equal(reports.length, 0);
  assert.equal(jobs[0]?.snapshot.text, 'We quickly left.');
  const next: Settings = { ...settings, target: 'TECHNICAL' };
  updateGrading(view, next);
  worker.respond();
  assert.equal(reports.length, 0);
  t.mock.timers.tick(0);
  worker.respond();
  assert.equal(reports[0]?.score, grade('We quickly left.').score);
  assert.equal(reports[0]?.issues[0]?.text, 'quickly');
  const start = () => plugin.getState(view.state)?.decorations.find()[0]?.from;
  updateGrading(view, next);
  assert.equal(start(), 4);
  view.dispatch(view.state.tr.insertText('Now ', 1));
  assert.equal(start(), 8);
});
