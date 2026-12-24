import { useEffect, useRef, useState } from 'react'
import { X, Sparkles, CodeXml, ArrowUp, RotateCcw, Check, Eye } from 'lucide-react'
import grader from '../../node_modules/gt-grader/dist/grade.ts?raw'
import { compile, type Sources } from './compiler'

const files = import.meta.glob<string>(['../editor/*.{ts,tsx,css}', '../grading/*.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
})
// The linked package builds a self-contained TypeScript version of the scorer.
// Customizing this module never changes the sibling checkout.
const original: Sources = {
  'gt-grader.ts': grader,
  ...Object.fromEntries(
    Object.entries(files).map(([name, body]) => [name.replace(/^\.\.\/(editor\/)?/, ''), body]),
  ),
}
export type Revision = { id: string; sources: Sources; js: string; css: string }
type Props = {
  current?: Revision
  preview?: Revision
  ready: boolean
  problem: string
  onPreview: (preview?: Revision) => void
  onKeep: (revision?: Revision) => void
  close: () => void
}
const examples = [
  ['Serif typography', '.ProseMirror, textarea.doc-title { font-family: Georgia, serif; }'],
  ['Blue headings', 'textarea.doc-title, .ProseMirror :is(h1,h2,h3) { color: var(--blue); }'],
  ['Large print', '.ProseMirror { font-size: 22px; line-height: 1.8; }'],
  ['Hide the toolbar', '.toolbar-frame { display: none; }'],
]
export default function Studio({
  current,
  preview,
  ready,
  problem,
  onPreview,
  onKeep,
  close,
}: Props) {
  const [sources, setSources] = useState(current?.sources ?? original)
  const [file, setFile] = useState('page.css')
  const [code, setCode] = useState(false)
  const [connected, setConnected] = useState(false)
  const [busy, setBusy] = useState('')
  const [prompt, setPrompt] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const request = useRef(new AbortController())
  const compiled = preview && preview.sources === sources
  useEffect(() => {
    const controller = new AbortController()
    request.current = controller
    fetch('/__gt/assistant', { signal: controller.signal })
      .then((r) => r.json())
      .then((s) => setConnected(!!s.available))
      .catch(() => {})
    return () => controller.abort()
  }, [])
  async function render(next: Sources, summary = '') {
    setBusy('Compiling…')
    setError('')
    setMessage(summary)
    setSources(next)
    try {
      const build = await compile(next)
      if (!request.current.signal.aborted)
        onPreview({ ...build, id: crypto.randomUUID(), sources: next })
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy('')
    }
  }
  async function ask() {
    if (!connected || !prompt.trim() || busy) return
    setBusy('Claude is editing…')
    setError('')
    setMessage('')
    try {
      const response = await fetch('/__gt/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-GT-Page': '1' },
        body: JSON.stringify({ prompt, sources }),
        signal: request.current.signal,
      })
      const result = await response.json()
      if (!response.ok) throw Error(result.error)
      const next = { ...sources }
      for (const { file, before, after } of result.edits)
        next[file] = before ? next[file].replace(before, () => after) : after
      setMessage(result.summary)
      if (result.edits.length) {
        setFile(result.edits[0].file)
        setPrompt('')
        await render(next, result.summary)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy('')
    }
  }
  return (
    <aside className="studio" aria-label="Customize editor">
      <header className="row-between">
        <h2>Customize gt.page</h2>
        <button title="Discard and close" aria-label="Close customization" onClick={close}>
          <X size={17} />
        </button>
      </header>
      <div className="tabs">
        <button aria-pressed={!code} onClick={() => setCode(false)}>
          <Sparkles size={14} />
          Ask Claude
        </button>
        <button aria-pressed={code} onClick={() => setCode(true)}>
          <CodeXml size={16} />
          Source
        </button>
      </div>
      <div className={'studio-content ' + (code ? 'coding' : '')}>
        {code ? (
          <>
            <select aria-label="Source file" value={file} onChange={(e) => setFile(e.target.value)}>
              {Object.keys(sources)
                .sort()
                .map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
            </select>
            <textarea
              key={file}
              aria-label="Editor source"
              className="source"
              value={sources[file]}
              disabled={!!busy}
              spellCheck={false}
              onChange={(e) => {
                setSources({ ...sources, [file]: e.target.value })
                setError('')
                setMessage('')
              }}
            />
          </>
        ) : (
          <>
            <p>Describe a change to the editor, toolbar, or writing rules.</p>
            <div className="ask">
              <textarea
                aria-label="Ask Claude"
                placeholder="Make long sentences turn blue and add a word count goal…"
                maxLength={6000}
                disabled={!!busy || !connected}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void ask()
                }}
              />
              <button
                className="dark-button"
                aria-label="Send to Claude"
                disabled={!prompt.trim() || !!busy || !connected}
                onClick={ask}
              >
                <ArrowUp size={16} />
              </button>
            </div>
            <p className="fine">
              {connected
                ? 'Claude Code receives your request and the source for the editor and gt-grader. Your drafts stay in this browser.'
                : 'Claude Code is unavailable. You can still edit source files or try a preset.'}
            </p>
            <h3>Try a preset</h3>
            {examples.map(([label, css]) => (
              <button
                className="example"
                disabled={!!busy}
                key={label}
                onClick={() => {
                  setFile('page.css')
                  void render(
                    { ...sources, 'page.css': sources['page.css'] + '\n' + css + '\n' },
                    label + ' applied to the preview.',
                  )
                }}
              >
                {label}
              </button>
            ))}
          </>
        )}
      </div>
      <footer>
        {busy ? (
          <p>{busy}</p>
        ) : error || problem ? (
          <p role="alert" className="danger">
            {error || problem}
          </p>
        ) : (
          message && <p>{message}</p>
        )}
        <p className="fine">
          {preview
            ? 'Preview uses a sample. Only keep code you trust. It can read and edit your documents.'
            : 'Changes open on a sample first. Closing this panel discards unkept changes.'}
        </p>
        <div className="studio-buttons">
          {compiled ? (
            <button
              disabled={!!busy}
              onClick={() => {
                onPreview()
                setSources(current?.sources ?? original)
                setMessage('')
                setError('')
              }}
            >
              Discard
            </button>
          ) : null}
          {compiled && !problem ? (
            <button
              className="dark-button"
              disabled={!ready || !!busy || !!error}
              onClick={() => onKeep(preview)}
            >
              <Check size={15} />
              Keep changes
            </button>
          ) : (
            <button className="dark-button" disabled={!!busy} onClick={() => render(sources)}>
              <Eye size={15} />
              Preview changes
            </button>
          )}
        </div>
        {current && (
          <button className="restore" onClick={() => onKeep()}>
            <RotateCcw size={14} />
            Restore default editor
          </button>
        )}
      </footer>
    </aside>
  )
}
