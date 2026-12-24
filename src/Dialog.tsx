import { useEffect, useRef, useState } from 'react'
import { FileText, X, Plus } from 'lucide-react'
import { localDocuments as store, type PageDocument } from './storage'
import { plaintext } from './documents'

export type Mode = 'Search documents' | 'Rename document' | 'Version history' | 'Delete document'
type Props = {
  mode: Mode
  doc: PageDocument
  docs: PageDocument[]
  close: () => void
  open: (id: string) => void
  remove: () => Promise<void>
  apply: (patch: Pick<PageDocument, 'title' | 'content'>) => void
}
export default function Dialog({ mode, doc, docs, close, open, remove, apply }: Props) {
  const [text, setText] = useState(mode === 'Rename document' ? doc.title : '')
  const [snapshots, setSnapshots] = useState<PageDocument[]>([])
  const [error, setError] = useState('')
  const ref = useRef<HTMLDialogElement>(null)
  const matches =
    mode === 'Search documents'
      ? docs.filter((d) =>
          (d.title + ' ' + plaintext(d)).toLowerCase().includes(text.toLowerCase()),
        )
      : []
  function fail(e: Error) {
    setError(e.message)
  }
  useEffect(() => {
    ref.current?.showModal()
    ref.current?.querySelector('input')?.select()
    if (mode === 'Version history') store.history(doc.id).then(setSnapshots).catch(fail)
  }, [doc.id, mode])
  async function snapshot() {
    await store.checkpoint(doc)
    setSnapshots(await store.history(doc.id))
  }
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-content">
        <div className="row-between">
          <h2>{mode}</h2>
          <button onClick={close} aria-label="Close">
            <X size={17} />
          </button>
        </div>
        {mode === 'Search documents' && (
          <>
            <input
              aria-label="Search documents"
              value={text}
              placeholder="Find a title or phrase…"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && matches[0]) open(matches[0].id)
              }}
            />
            {matches.map((d) => (
              <button className="search-result" key={d.id} onClick={() => open(d.id)}>
                <FileText size={15} />
                <span className="ellipsis">{d.title || 'Untitled'}</span>
              </button>
            ))}
            {!matches.length && <p>No matching documents.</p>}
          </>
        )}
        {mode === 'Rename document' && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              apply({ title: text.trim(), content: doc.content })
            }}
          >
            <input value={text} aria-label="New title" onChange={(e) => setText(e.target.value)} />
            <button className="dark-button">Rename</button>
          </form>
        )}
        {mode === 'Delete document' && (
          <>
            <p>
              Delete “{doc.title || 'Untitled'}” and all its saved versions from this browser? This
              can’t be undone.
            </p>
            <div className="dialog-actions">
              <button onClick={close}>Cancel</button>
              <button className="destroy" onClick={() => remove().catch(fail)}>
                Delete
              </button>
            </div>
          </>
        )}
        {mode === 'Version history' && (
          <>
            <p>
              Save up to 25 snapshots on this device. Restoring a version saves a copy of your
              current draft first.
            </p>
            <button className="dark-button" onClick={() => snapshot().catch(fail)}>
              <Plus size={15} />
              Save snapshot
            </button>
            {snapshots.map((item) => (
              <div className="version" key={item.updatedAt}>
                <div>
                  <strong>{item.title || 'Untitled'}</strong>
                  <small>{new Date(item.updatedAt).toLocaleString()}</small>
                  <span className="ellipsis">{plaintext(item).slice(0, 65)}</span>
                </div>
                <button
                  onClick={() =>
                    store
                      .checkpoint(doc)
                      .then(() => apply({ title: item.title, content: item.content }))
                      .catch(fail)
                  }
                >
                  Restore
                </button>
              </div>
            ))}
          </>
        )}
        {error && <p className="danger">{error}</p>}
      </div>
    </dialog>
  )
}
