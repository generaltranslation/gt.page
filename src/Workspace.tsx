import { panelWidth, type Panel } from './editor/sidebar'
import { SidebarHandle } from './editor/SidebarHandle'
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
  useState,
} from 'react'
import {
  PanelLeft,
  PanelRight,
  Check,
  ChevronDown,
  Download,
  FileText,
  History,
  CodeXml,
  Copy,
  Trash2,
  Plus,
  Search,
  Moon,
  Sun,
  Upload,
  Monitor,
  FileJson,
  FileCode2,
  FileType,
  CloudOff,
  PenLine,
} from 'lucide-react'
import { localDocuments as store, type PageDocument } from './storage'
import { makeDocument, starterDocs, readFile, download, sample, sampleTitle } from './documents'
import Page, { type PageProps } from './editor/Page'
import type { Settings } from './grading/index'
import type { Revision } from './remix/Studio'
import Dialog, { type Mode } from './Dialog'

const Studio = lazy(() => import('./remix/Studio'))
const Frame = lazy(() => import('./remix/Frame'))
const defaults: Settings = { target: 'NORMAL', rules: [], disabled: [] }
function preference<T>(name: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem('gt-page-' + name) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
function remember(name: string, value: unknown) {
  try {
    localStorage.setItem('gt-page-' + name, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
function outline(body: PageDocument['content']) {
  const headings: { title: string; level: number }[] = []
  function visit(node: typeof body) {
    if (node.type === 'heading')
      headings.push({
        title: node.content?.map((n: typeof body) => n.text).join('') || 'Untitled heading',
        level: node.attrs?.level || 2,
      })
    else node.content?.forEach(visit)
  }
  visit(body)
  return headings
}
function watchViewport(update: () => void) {
  window.addEventListener('resize', update)
  return () => window.removeEventListener('resize', update)
}

function usePanelWidth(panel: Panel, viewport: number) {
  const key = panel + '-width'
  const [saved, setSaved] = useState<unknown>(() => preference(key, null))
  function resize(value: number | null) {
    const next = value === null ? null : panelWidth(panel, viewport, value)
    setSaved(next)
    remember(key, next)
  }
  return [panelWidth(panel, viewport, saved), resize] as const
}

const narrow = () => window.innerWidth < 1080
const previewDoc = { id: 'preview', title: sampleTitle, content: sample }

export default function Workspace() {
  const layout = useRef<HTMLDivElement>(null)
  const viewport = useSyncExternalStore(watchViewport, () => window.innerWidth)
  const [libraryWidth, resizeLibrary] = usePanelWidth('library', viewport)
  const [studioWidth, resizeStudio] = usePanelWidth('studio', viewport)
  const [writingWidth, resizeWriting] = usePanelWidth('writing', viewport)
  const [docs, setDocs] = useState<PageDocument[]>([])
  const [active, setActive] = useState('')
  const doc = docs.find((d) => d.id === active)
  const [status, setStatus] = useState<'Saving' | 'Saved' | 'Unsaved'>('Saved')
  const [error, setError] = useState('')
  const [menu, setMenu] = useState('')
  const [mode, setMode] = useState<Mode>()
  const [left, setLeft] = useState(() => !narrow() && preference('library', true))
  const [panel, setPanel] = useState(() => window.innerWidth >= 900 && preference('writing', true))
  const [settings, setSettings] = useState<Settings>(() => preference('settings', defaults))
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'light')
  const [jump, setJump] = useState<{ index: number }>()
  const [generation, reset] = useState(0)
  const [studio, showStudio] = useState(false)
  const [custom, setCustom] = useState<Revision | undefined>(() =>
    new URLSearchParams(location.search).has('safe') ? undefined : preference('build', undefined),
  )
  const [preview, setPreview] = useState<Revision>()
  const [ready, setReady] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const upload = useRef<HTMLInputElement>(null)
  const rev = useRef(0)
  // Batchable edits from a custom frame may arrive before React has re-rendered.
  const latest = useRef(doc)
  latest.current = doc
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1080px)')
    const tablet = window.matchMedia('(min-width: 900px)')
    const libraryMode = () => setLeft(desktop.matches && preference('library', true))
    const writingMode = () => setPanel(tablet.matches && preference('writing', true))
    desktop.addEventListener('change', libraryMode)
    tablet.addEventListener('change', writingMode)
    return () => {
      desktop.removeEventListener('change', libraryMode)
      tablet.removeEventListener('change', writingMode)
    }
  }, [])
  function fail(e: unknown) {
    setError(e instanceof Error ? e.message : String(e))
  }
  function open(id: string) {
    setActive(id)
    remember('active', id)
    setJump(undefined)
    setMode(undefined)
    setMenu('')
    if (narrow()) setLeft(false)
  }
  useEffect(() => {
    let canceled = false
    async function load() {
      let list = await store.list()
      if (canceled) return
      if (!list.length) {
        list = starterDocs()
        await Promise.all(list.map((d) => store.save(d)))
      }
      if (canceled) return
      setDocs(list)
      const saved = preference('active', '')
      setActive(list.some((d) => d.id === saved) ? saved : list[0].id)
    }
    load().catch(fail)
    return () => {
      canceled = true
    }
  }, [])
  useEffect(() => {
    document.title = (doc?.title || 'Untitled') + ' · gt.page'
  }, [doc?.title])
  useEffect(() => {
    function dismiss(e: MouseEvent) {
      if (!(e.target as HTMLElement).closest('.dropdown')) setMenu('')
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenu('')
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !studio) {
        e.preventDefault()
        setMode('Search documents')
        setMenu('')
      }
    }
    document.addEventListener('click', dismiss)
    window.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('click', dismiss)
      window.removeEventListener('keydown', key)
    }
  }, [studio])
  function save(d: PageDocument) {
    const serial = ++rev.current
    setStatus('Saving')
    store
      .save(d)
      .then(() => {
        if (serial === rev.current) setStatus('Saved')
      })
      .catch((e) => {
        fail(e)
        setStatus('Unsaved')
      })
  }
  function add(d: PageDocument) {
    setDocs((prev) => [d, ...prev])
    open(d.id)
    save(d)
  }
  function update(change: Parameters<PageProps['onChange']>[0]) {
    if (!doc) return
    const next = {
      ...(latest.current?.id === doc.id ? latest.current : doc),
      ...change,
      updatedAt: Date.now(),
    }
    latest.current = next
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? next : d)))
    save(next)
  }
  async function remove() {
    if (!doc) return
    const list = docs.filter((d) => d.id !== doc.id)
    if (!list.length) {
      list.push(makeDocument())
      await store.save(list[0])
    }
    await store.remove(doc.id)
    setDocs(list)
    open(list[0].id)
  }
  function togglePanel(show: boolean) {
    setPanel(show)
    if (!narrow()) remember('writing', show)
  }
  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light'
    setTheme(next)
    document.documentElement.dataset.theme = next
    try {
      localStorage.setItem('gt-page-theme', next)
    } catch {
      fail('Theme could not be saved.')
    }
  }
  function changeSettings(next: Settings) {
    setSettings(next)
    if (!remember('settings', next)) fail('Writing rules could not be saved.')
  }
  function startPreview(value?: Revision) {
    setReady(false)
    setPreviewError('')
    setPreview(value)
  }
  function keep(value?: Revision) {
    if (!remember('build', value ?? null)) {
      fail('Unable to store the custom editor. Check available browser storage.')
      return
    }
    if (location.search.includes('safe')) history.replaceState(null, '', location.pathname)
    setCustom(value)
    startPreview()
    showStudio(false)
    setError('')
  }
  function toggleStudio() {
    startPreview()
    showStudio(!studio)
    setMenu('')
  }
  if (!doc) return <div className="opening">{error || 'Opening documents…'}</div>
  const title = doc.title.trim() || 'Untitled'
  const headings = outline(doc.content)
  const pageProps: PageProps = {
    doc,
    onChange: update,
    panel,
    onPanel: togglePanel,
    writingWidth,
    onWritingWidth: resizeWriting,
    settings,
    onSettings: changeSettings,
    jump,
  }
  const previewProps: PageProps = {
    doc: previewDoc,
    onChange: () => {},
    panel: false,
    onPanel: () => {},
    writingWidth,
    onWritingWidth: () => {},
    settings: defaults,
    onSettings: () => {},
  }
  const key = doc.id + ':' + generation
  return (
    <div
      className="workspace"
      ref={layout}
      style={
        {
          '--library-width': libraryWidth + 'px',
          '--studio-width': studioWidth + 'px',
        } as CSSProperties
      }
    >
      <header className="topbar">
        <div className="identity">
          <img width="25" height="25" src="/gt-logo.svg" alt="" />
          gt.page
        </div>
        <button
          className="library-toggle"
          aria-label="Toggle library"
          title="Toggle library"
          onClick={() => {
            if (studio) {
              toggleStudio()
              setLeft(true)
              return
            }
            setLeft(!left)
            if (!narrow()) remember('library', !left)
          }}
        >
          <PanelLeft size={17} />
        </button>
        <div className="header-line" />
        {!preview ? (
          <>
            <div className="dropdown file-menu">
              <button
                aria-expanded={menu === 'file'}
                onClick={() => setMenu(menu === 'file' ? '' : 'file')}
              >
                <span className="ellipsis">{title}</span>
                <ChevronDown size={14} />
              </button>
              {menu === 'file' && (
                <div className="menu" onClick={() => setMenu('')}>
                  <button onClick={() => setMode('Rename document')}>
                    <PenLine />
                    Rename
                  </button>
                  <button onClick={() => add(makeDocument(title + ' (copy)', doc.content))}>
                    <Copy />
                    Duplicate
                  </button>
                  <button onClick={() => setMode('Version history')}>
                    <History />
                    Version history
                  </button>
                  <button className="danger" onClick={() => setMode('Delete document')}>
                    <Trash2 />
                    Delete
                  </button>
                </div>
              )}
            </div>
            <div className="save-state" title="Stored in this browser">
              {status === 'Saved' ? (
                <Check size={14} />
              ) : status === 'Unsaved' ? (
                <CloudOff size={14} />
              ) : null}
              {status}
            </div>
          </>
        ) : (
          <span className="preview-label">Preview · Sample document</span>
        )}
        <div className="actions">
          {!preview && (
            <button
              className="history-toggle"
              onClick={() => setMode('Version history')}
              title="Version history"
              aria-label="Version history"
            >
              <History size={17} />
            </button>
          )}
          <button
            className="customize"
            aria-label="Customize"
            aria-pressed={studio}
            onClick={toggleStudio}
          >
            <CodeXml size={16} />
            <span>Customize</span>
          </button>
          {!preview && (
            <div className="dropdown">
              <button
                className="dark-button export"
                aria-label="Export"
                aria-expanded={menu === 'export'}
                onClick={() => setMenu(menu === 'export' ? '' : 'export')}
              >
                <Download size={15} />
                <span>Export</span>
                <ChevronDown size={13} />
              </button>
              {menu === 'export' && (
                <div className="menu right" onClick={() => setMenu('')}>
                  <button onClick={() => download(doc, 'html').catch(fail)}>
                    <FileCode2 />
                    Web page (.html)
                  </button>
                  <button onClick={() => download(doc, 'md').catch(fail)}>
                    <FileType />
                    Markdown (.md)
                  </button>
                  <button onClick={() => download(doc, 'txt').catch(fail)}>
                    <FileText />
                    Plain text (.txt)
                  </button>
                  <button onClick={() => download(doc, 'json').catch(fail)}>
                    <FileJson />
                    gt.page (.json)
                  </button>
                </div>
              )}
            </div>
          )}
          {!preview && (
            <>
              <div className="header-line" />
              <button
                aria-label="Toggle writing panel"
                title="Toggle writing panel"
                onClick={() => togglePanel(!panel)}
              >
                <PanelRight size={17} />
              </button>
            </>
          )}
        </div>
      </header>
      <div className="body">
        {studio ? (
          <Suspense fallback={<aside className="studio">Loading source…</aside>}>
            <Studio
              current={custom}
              preview={preview}
              ready={ready}
              problem={previewError}
              onPreview={startPreview}
              onKeep={keep}
              close={toggleStudio}
            />
          </Suspense>
        ) : (
          left && (
            <>
              <div className="scrim" onClick={() => setLeft(false)} />
              <aside className="library" aria-label="Library">
                <div className="quick">
                  <button className="new-doc" onClick={() => add(makeDocument())}>
                    <Plus size={17} />
                    New document
                  </button>
                  <button onClick={() => setMode('Search documents')}>
                    <Search size={16} />
                    Search<kbd>⌘ K</kbd>
                  </button>
                </div>
                <div className="nav-scroll">
                  <nav>
                    <h2>Documents</h2>
                    {docs.map((item) => (
                      <button
                        key={item.id}
                        aria-current={item.id === active ? 'page' : undefined}
                        onClick={() => open(item.id)}
                      >
                        <FileText size={15} />
                        <span className="ellipsis">{item.title.trim() || 'Untitled'}</span>
                      </button>
                    ))}
                  </nav>
                  {headings.length > 0 && (
                    <nav className="outline">
                      <h2>Outline</h2>
                      {headings.map(({ title: label, level }, i) => (
                        <button
                          className={jump?.index === i ? 'selected' : ''}
                          style={{ paddingLeft: 13 + Math.max(0, level - 2) * 10 }}
                          key={i}
                          onClick={() => {
                            setJump({ index: i })
                            if (narrow()) setLeft(false)
                          }}
                        >
                          <span className="ellipsis">{label}</span>
                        </button>
                      ))}
                    </nav>
                  )}
                </div>
                <div className="library-footer">
                  <button onClick={() => upload.current?.click()}>
                    <Upload size={15} />
                    Import document
                  </button>
                  <input
                    ref={upload}
                    type="file"
                    accept=".txt,.json,.md"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file)
                        readFile(file)
                          .then(add)
                          .catch(() => fail('Choose a valid gt.page JSON or plain text file.'))
                      e.target.value = ''
                    }}
                  />
                  <div>
                    <Monitor size={15} />
                    On this device
                    <button onClick={toggleTheme} aria-label="Toggle theme" title="Toggle theme">
                      {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
                    </button>
                  </div>
                </div>
              </aside>
            </>
          )
        )}
        {(studio || left) && (
          <SidebarHandle
            key={studio ? 'studio' : 'library'}
            panel={studio ? 'studio' : 'library'}
            width={studio ? studioWidth : libraryWidth}
            layout={layout}
            onResize={studio ? resizeStudio : resizeLibrary}
          />
        )}
        {/* Keep the real editor mounted behind a preview so discarding a change
            preserves the cursor, scroll position and undo stack. */}
        <div className="real-page" hidden={!!preview}>
          {custom ? (
            <Suspense fallback={null}>
              <Frame
                key={key + custom.id}
                {...pageProps}
                theme={theme}
                build={custom}
                onReady={() => {}}
                onError={fail}
              />
            </Suspense>
          ) : (
            <Page key={key} {...pageProps} />
          )}
        </div>
        {preview && (
          <Suspense fallback={null}>
            <Frame
              key={preview.id}
              {...previewProps}
              theme={theme}
              build={preview}
              onReady={() => setReady(true)}
              onError={setPreviewError}
            />
          </Suspense>
        )}
      </div>
      {mode && (
        <Dialog
          mode={mode}
          doc={doc}
          docs={docs}
          close={() => setMode(undefined)}
          open={open}
          remove={remove}
          apply={(patch) => {
            update(patch)
            reset((n) => n + 1)
            setMode(undefined)
          }}
        />
      )}
      {error && (
        <div className="warning" role="alert">
          {error} {custom && <button onClick={() => keep()}>Restore default editor</button>}
          <button onClick={() => setError('')}>Dismiss</button>
        </div>
      )}
    </div>
  )
}
