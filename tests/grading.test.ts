import assert from 'node:assert/strict'
import test from 'node:test'
import { schema } from 'prosemirror-schema-basic'
import { EditorState, type Transaction } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { project, type Request, type Settings } from '../src/grading/document.ts'
import { analyze } from '../src/grading/analyze.ts'
import { createGradingPlugin, updateGrading, type Report } from '../src/grading/index.ts'

const settings: Settings = { target: 'NORMAL', disabled: [], rules: [] }
const phrase = { id: '1', phrase: 'check in', replacement: 'arrive', message: 'Use fewer words.' }

test('map UTF-16 text through marks, hard breaks, empty blocks and nested blocks', () => {
  const doc = schema.node('doc', null, [
    schema.node('paragraph', null, [
      schema.text('👋 Cafe\u0301 che'),
      schema.text('ck', [schema.mark('strong')]),
      schema.text(' in'),
      schema.node('hard_break'),
      schema.text('check'),
    ]),
    schema.node('paragraph'),
    schema.node('blockquote', null, [schema.node('paragraph', null, schema.text('in. CHECK IN.'))]),
  ])
  const snapshot = project(doc)
  const report = analyze({ snapshot, settings: { ...settings, rules: [phrase] } })
  assert.equal(snapshot.text, '👋 Cafe\u0301 check in\ncheck\nin. CHECK IN.')
  for (const issue of report.issues) {
    assert.equal(doc.textBetween(issue.from, issue.to), issue.text)
  }
  const custom = report.issues.filter((i) => i.type === 'custom')
  assert.deepEqual(
    custom.map((i) => i.text),
    ['check in', 'CHECK IN'],
  )
  assert.equal(custom[0]?.from, 1 + '👋 Cafe\u0301 '.length)
  assert.equal(custom[0]?.message, phrase.message)
  assert.equal(custom[0]?.replacement, phrase.replacement)
})

test('match literal phrases and whole words without consuming neighboring tokens', () => {
  const text = 'Precheck in, check into, CHECK  in, check in. [x]+ [xx] 👀'
  const rules = [phrase, { ...phrase, id: '2', phrase: '[x]+' }]
  const snapshot = { text, runs: [{ pos: 1, start: 0 }] }
  const report = analyze({ snapshot, settings: { ...settings, rules } })
  assert.deepEqual(
    report.issues.filter((i) => i.type === 'custom').map((i) => i.text),
    ['CHECK  in', 'check in', '[x]+'],
  )
})

test('preserve overlapping findings, and change checks without changing the score', () => {
  const text =
    'The report was quickly reviewed by the committee.\n' +
    'The details were discussed by members of the committee over several months.'
  const snapshot = { text, runs: [{ start: 0, pos: 1 }] }
  const before = analyze({ snapshot, settings })
  const after = analyze({
    snapshot,
    settings: { ...settings, target: 'ACCESSIBLE', disabled: ['adverb'] },
  })
  assert.deepEqual(
    before.issues.slice(0, 2).map((i) => i.text),
    ['was quickly reviewed', 'quickly'],
  )
  assert.equal(before.score, after.score)
  assert.equal(
    before.issues.some((i) => i.type === 'hard'),
    false,
  )
  assert.equal(
    after.issues.some((i) => i.type === 'hard'),
    true,
  )
  assert.equal(
    after.issues.some((i) => i.type === 'adverb'),
    false,
  )
})

test('discard stale worker responses, coalesce typing, and remap decorations during edits', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const reports: Report[] = []
  const jobs: Request[] = []
  class FakeWorker {
    postMessage(job: Request) {
      jobs.push(job)
    }
    onmessage!: (event: { data: Report }) => void
    respond() {
      this.onmessage({ data: analyze(jobs.shift()!) })
    }
    terminate() {}
  }
  const worker = new FakeWorker()
  const previous = globalThis.Worker
  Object.defineProperty(globalThis, 'Worker', {
    value: function () {
      return worker
    },
    configurable: true,
  })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'Worker', { value: previous })
    else Reflect.deleteProperty(globalThis, 'Worker')
  })

  const plugin = createGradingPlugin(settings, (report) => reports.push(report))
  const view = {
    state: EditorState.create({ schema, plugins: [plugin] }),
    dispatch(tr: Transaction) {
      const prev = view.state
      view.state = prev.apply(tr)
      mounted.update?.(view, prev)
    },
  } as EditorView
  const mounted = plugin.spec.view!(view)
  t.after(() => mounted.destroy?.())
  t.mock.timers.tick(0)
  view.dispatch(view.state.tr.insertText('We '))
  view.dispatch(view.state.tr.insertText('check in.'))
  t.mock.timers.tick(200)
  assert.equal(jobs.length, 1)
  worker.respond()
  assert.equal(reports.length, 0)
  assert.equal(jobs[0]?.snapshot.text, 'We check in.')
  const next = { ...settings, rules: [phrase] }
  updateGrading(view, next)
  worker.respond()
  assert.equal(reports.length, 0)
  t.mock.timers.tick(0)
  worker.respond()
  assert.equal(reports[0]?.issues[0]?.text, 'check in')
  const start = () => plugin.getState(view.state)?.decorations.find()[0]?.from
  updateGrading(view, next)
  assert.equal(start(), 4)
  view.dispatch(view.state.tr.insertText('Now ', 1))
  assert.equal(start(), 8)
})
