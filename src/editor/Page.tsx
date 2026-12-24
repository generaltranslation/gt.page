import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { EditorView } from 'prosemirror-view'
import { EditorState, TextSelection } from 'prosemirror-state'
import { keymap } from 'prosemirror-keymap'
import { baseKeymap, toggleMark, setBlockType } from 'prosemirror-commands'
import { sinkListItem, liftListItem, splitListItem } from 'prosemirror-schema-list'
import { history, undo, redo } from 'prosemirror-history'
import { createGradingPlugin, updateGrading, type Report, type Settings } from '../grading/index.ts'
import Toolbar from './Toolbar'
import Writing from './Writing'
import { schema } from './schema'

export type PageProps = {
  doc: { id: string; title: string; content: Record<string, any> }
  panel: boolean
  onPanel: (show: boolean) => void
  onChange: (update: { title?: string; content?: Record<string, any> }) => void
  settings: Settings
  onSettings: (s: Settings) => void
  jump?: { index: number }
}

const keys = keymap({
  'Mod-z': undo,
  'Mod-Shift-z': redo,
  'Mod-y': redo,
  'Mod-b': toggleMark(schema.marks.strong),
  'Mod-i': toggleMark(schema.marks.em),
  'Mod-u': toggleMark(schema.marks.underline),
  'Mod-Alt-1': setBlockType(schema.nodes.heading, { level: 1 }),
  'Mod-Alt-2': setBlockType(schema.nodes.heading, { level: 2 }),
  'Mod-Alt-0': setBlockType(schema.nodes.paragraph),
  Enter: splitListItem(schema.nodes.list_item),
  Tab: sinkListItem(schema.nodes.list_item),
  'Shift-Tab': liftListItem(schema.nodes.list_item),
})
const blank: Report = { words: 0, letters: 0, issues: [], sentences: 0, score: 0 }

export default function Page(props: PageProps) {
  const { doc, settings, onChange, panel, onPanel, jump } = props
  const body = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLTextAreaElement>(null)
  const [view, setView] = useState<EditorView>()
  const [report, setReport] = useState(blank)
  const [issue, setIssue] = useState<number>()
  const [, redraw] = useState(0)
  const live = useRef(props)
  live.current = props
  useLayoutEffect(() => {
    const mount = body.current!
    const initial = schema.nodeFromJSON(doc.content)
    const v = new EditorView(mount, {
      state: EditorState.create({
        schema,
        doc: initial,
        selection: TextSelection.findFrom(initial.resolve(0), 1, true) ?? undefined,
        plugins: [keys, keymap(baseKeymap), history(), createGradingPlugin(settings, setReport)],
      }),
      attributes: {
        'aria-label': 'Document body',
        role: 'textbox',
        'aria-multiline': 'true',
        spellcheck: 'true',
      },
      handleDOMEvents: {
        click: (_, e) => {
          const mark = (e.target as Element).closest<HTMLElement>('[data-issue]')
          setIssue(mark ? Number(mark.dataset.issue) : undefined)
          // Keep a narrow writing surface usable when tapping highlighted text.
          if (mark && window.innerWidth >= 900) live.current.onPanel(true)
          return false
        },
      },
      dispatchTransaction(this: EditorView, tr) {
        const prev = this.state
        const next = prev.apply(tr)
        this.updateState(next)
        if (
          !next.selection.eq(prev.selection) ||
          next.storedMarks !== prev.storedMarks ||
          tr.docChanged
        )
          redraw((n) => n + 1)
        if (tr.docChanged) {
          setIssue(undefined)
          live.current.onChange({ content: next.doc.toJSON() })
        }
      },
    })
    setView(v)
    if (!doc.title && !v.state.doc.textContent) title.current?.focus()
    return () => v.destroy()
  }, [doc.id])
  useEffect(() => {
    if (view && !view.isDestroyed) {
      updateGrading(view, settings)
      setIssue(undefined)
    }
  }, [settings, view])
  useLayoutEffect(() => {
    const field = title.current!
    const resize = () => {
      field.style.height = 'auto'
      field.style.height = field.scrollHeight + 'px'
    }
    resize()
    // Observe the viewport. The paper's height changes when resizing the title.
    const observer = new ResizeObserver(resize)
    observer.observe(field.closest('.scroll-page')!)
    document.fonts.addEventListener('loadingdone', resize)
    return () => {
      document.fonts.removeEventListener('loadingdone', resize)
      observer.disconnect()
    }
  }, [doc.title])
  useEffect(() => {
    if (jump && view) {
      const target =
        jump.index === -1
          ? title.current
          : view.dom.querySelectorAll('h1,h2,h3,h4,h5,h6')[jump.index]
      target?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }
  }, [jump, view])
  function select(index: number) {
    const finding = report.issues[index]
    if (
      !view ||
      !finding ||
      finding.to > view.state.doc.content.size ||
      view.state.doc.textBetween(finding.from, finding.to) !== finding.text
    )
      return
    setIssue(index)
    view.focus()
    view.dispatch(
      view.state.tr
        .setSelection(TextSelection.create(view.state.doc, finding.from, finding.to))
        .scrollIntoView(),
    )
  }
  const active = report.issues[issue ?? -1]
  function replace() {
    if (
      !view ||
      !active?.replacement ||
      active.to > view.state.doc.content.size ||
      view.state.doc.textBetween(active.from, active.to) !== active.text
    )
      return
    view.dispatch(
      view.state.tr.insertText(active.replacement, active.from, active.to).scrollIntoView(),
    )
    view.focus()
  }
  return (
    <div className="page-workspace">
      <main className="editor-area">
        {view ? <Toolbar view={view} /> : <div className="toolbar-frame" />}
        <div className="scroll-page">
          <article className="paper">
            <textarea
              ref={title}
              className="doc-title"
              aria-label="Document title"
              placeholder="Untitled"
              rows={1}
              value={doc.title}
              onChange={(e) => onChange({ title: e.currentTarget.value.replace(/[\r\n]+/g, ' ') })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  if (view) {
                    view.focus()
                    const root = view.state.doc
                    const start =
                      TextSelection.findFrom(root.resolve(0), 1, true) ??
                      TextSelection.atStart(root)
                    view.dispatch(view.state.tr.setSelection(start).scrollIntoView())
                  }
                }
              }}
            />
            <div ref={body} className="writing-surface" />
          </article>
        </div>
        <footer className="doc-stats">
          <span>{report.words.toLocaleString('en-US')} words</span>
          <b>·</b>
          <span>{report.sentences} sentences</span>
          <b>·</b>
          <span>{Math.ceil(report.words / 230)} min read</span>
          <button onClick={() => onPanel(!panel)} title="Toggle writing analysis">
            {report.score ? 'Grade ' + report.score : 'Writing analysis'}
          </button>
        </footer>
      </main>
      {panel && (
        <Writing
          {...props}
          report={report}
          select={select}
          selected={issue}
          clear={() => setIssue(undefined)}
          replace={replace}
        />
      )}
    </div>
  )
}
