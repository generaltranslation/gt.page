import { useEffect, useRef, useState } from 'react'
import { X, RotateCcw, Check, Eye, MessageSquare, CodeXml } from 'lucide-react'
import { Chat, Picker } from './Chat'
import grader from '../../node_modules/gt-grader/dist/grade.ts?raw'
import { studio } from './messages.en-US.ts'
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
export type Revision = {
  id: string
  sources: Sources
  js: string
  css: string
}
type Props = {
  current?: Revision
  preview?: Revision
  ready: boolean
  problem: string
  onPreview: (preview?: Revision) => void
  onKeep: (revision?: Revision) => void
  close: () => void
}
export default function Studio({
  current,
  preview,
  ready,
  problem,
  onPreview,
  onKeep,
  close,
}: Props) {
  const baseline = current?.sources ?? original
  const [sources, setSources] = useState(baseline)
  const [file, setFile] = useState('page.css')
  const [code, setCode] = useState(false)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const mounted = useRef(false)
  const compiled = preview && preview.sources === sources
  const changed = Object.keys(sources).filter((name) => sources[name] !== baseline[name])
  const pending = busy || editing
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  async function render(next: Sources, files: string[] = []) {
    setBusy(true)
    setError('')
    setSources(next)
    if (files[0]) setFile(files[0])
    try {
      const build = await compile(next)
      if (mounted.current) onPreview({ ...build, id: crypto.randomUUID(), sources: next })
    } catch (e) {
      if (mounted.current) {
        onPreview()
        setError(e instanceof Error ? e.message : String(e))
      }
    } finally {
      setBusy(false)
    }
  }
  function discard() {
    onPreview()
    setSources(baseline)
    setFile('page.css')
    setError('')
  }
  return (
    <aside className="studio" aria-label="Customize editor">
      <header className="row-between">
        <h2>{studio.title}</h2>
        <button className="studio-switch" onClick={() => setCode(!code)}>
          {code ? (
            <>
              <MessageSquare size={14} />
              {studio.chat}
            </>
          ) : (
            <>
              <CodeXml size={16} />
              {studio.source}
            </>
          )}
        </button>
        <button title={studio.discardAndClose} aria-label={studio.close} onClick={close}>
          <X size={16} />
        </button>
      </header>
      <div hidden={code} className="studio-content studio-chat">
        <Chat
          sources={sources}
          compileError={error}
          busy={busy}
          editing={editing}
          setEditing={setEditing}
          onEdit={render}
        />
      </div>
      {code && (
        <div className="studio-content coding">
          <Picker
            aria-label={studio.sourceFile}
            value={file}
            options={Object.keys(sources)
              .sort()
              .map((value) => ({ value, label: value }))}
            onChange={(e) => setFile(e.target.value)}
          />
          <textarea
            key={file}
            aria-label={studio.editorSource}
            className="source"
            value={sources[file] ?? ''}
            disabled={pending}
            spellCheck={false}
            onChange={(e) => {
              setSources({ ...sources, [file]: e.target.value })
              setError('')
            }}
          />
        </div>
      )}
      {(busy || error || problem || changed.length > 0 || preview || code || current) && (
        <footer>
          {busy ? (
            <output>{studio.compiling}</output>
          ) : (
            (error || problem) && (
              <p role="alert" className="danger">
                {error || problem}
              </p>
            )
          )}
          {!!changed.length && (
            <details className="changed-files">
              <summary>
                {studio.changed} ({changed.length})
              </summary>
              {changed.map((name) => (
                <button
                  key={name}
                  onClick={() => {
                    setFile(name)
                    setCode(true)
                  }}
                >
                  {name}
                </button>
              ))}
            </details>
          )}
          {compiled && <p className="fine">{studio.previewNote}</p>}
          <div className="studio-buttons">
            {(preview || changed.length > 0) && (
              <button disabled={pending} onClick={discard}>
                {studio.discard}
              </button>
            )}
            {compiled && !problem ? (
              <button
                className="dark-button"
                disabled={!ready || pending || !!error}
                onClick={() => onKeep(preview)}
              >
                <Check size={16} />
                {studio.keep}
              </button>
            ) : (
              (code || changed.length > 0) && (
                <button className="dark-button" disabled={pending} onClick={() => render(sources)}>
                  <Eye size={16} />
                  {studio.preview}
                </button>
              )
            )}
          </div>
          {current && (
            <button className="restore" disabled={pending} onClick={() => onKeep()}>
              <RotateCcw size={14} />
              {studio.restore}
            </button>
          )}
        </footer>
      )}
    </aside>
  )
}
