import { SidebarHandle } from './SidebarHandle'
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { EditorView } from 'prosemirror-view'
import { EditorState, TextSelection } from 'prosemirror-state'
import { keymap } from 'prosemirror-keymap'
import { bodyStart, createPage, pageFields, enterBody, backToTitle } from './pageDocument'
import { baseKeymap, chainCommands, toggleMark, setBlockType } from 'prosemirror-commands'
import { sinkListItem, liftListItem, splitListItem } from 'prosemirror-schema-list'
import { history, undo, redo } from 'prosemirror-history'
import { createGradingPlugin, updateGrading, type Report, type Settings } from '../grading/index.ts'
import Toolbar from './Toolbar'
import Writing from './Writing'
import { schema } from './schema'

export type PageProps = {
  doc: { id: string; title: string; content: Record<string, any> }
  writingWidth: number
  onWritingWidth: (width: number | null) => void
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
  Enter: chainCommands(enterBody, splitListItem(schema.nodes.list_item)),
  Backspace: backToTitle,
  Tab: sinkListItem(schema.nodes.list_item),
  'Shift-Tab': liftListItem(schema.nodes.list_item),
})
const blank: Report = { words: 0, letters: 0, issues: [], sentences: 0, score: 0 }

export default function Page(props: PageProps) {
  const { doc, settings, panel, onPanel, jump } = props
  const layout = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<EditorView>()
  const [report, setReport] = useState(blank)
  const [issue, setIssue] = useState<number>()
  const [, redraw] = useState(0)
  const live = useRef(props)
  live.current = props
  useLayoutEffect(() => {
    const mount = body.current!
    const initial = createPage(doc)
    const blankPage =
      !doc.title &&
      !initial.textContent &&
      initial.childCount === 2 &&
      initial.child(1).type === schema.nodes.paragraph
    const v = new EditorView(mount, {
      state: EditorState.create({
        schema,
        doc: initial,
        selection: blankPage ? TextSelection.atStart(initial) : bodyStart(initial),
        plugins: [keys, keymap(baseKeymap), history(), createGradingPlugin(settings, setReport)],
      }),
      attributes: {
        'aria-label': 'Document title and body',
        role: 'textbox',
        'aria-multiline': 'true',
        spellcheck: 'true',
      },
      handleDOMEvents: {
        click: (_, e) => {
          // A drag can end over a suggestion. Opening the panel would move the text.
          if (!document.getSelection()?.isCollapsed) return false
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
          live.current.onChange(pageFields(next.doc))
        }
      },
    })
    setView(v)
    if (blankPage) v.focus()
    return () => v.destroy()
  }, [doc.id])
  useEffect(() => {
    if (view && !view.isDestroyed) {
      updateGrading(view, settings)
      setIssue(undefined)
    }
  }, [settings, view])
  useEffect(() => {
    if (jump && view) {
      const target =
        jump.index === -1
          ? view.dom.querySelector('.doc-title')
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
    <div
      className="page-workspace"
      ref={layout}
      style={{ '--writing-width': props.writingWidth + 'px' } as CSSProperties}
    >
      <main className="editor-area">
        {view ? <Toolbar view={view} /> : <div className="toolbar-frame" />}
        <div className="scroll-page">
          <article className="paper">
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
        <SidebarHandle
          panel="writing"
          layout={layout}
          width={props.writingWidth}
          onResize={props.onWritingWidth}
        />
      )}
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
