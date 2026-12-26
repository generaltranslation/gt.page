import { createPortal } from 'react-dom';
import { panelWidth, type Panel } from '../editor/sidebar';
import { SidebarHandle } from '../editor/SidebarHandle';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
  useState,
} from 'react';
import { ExclamationTriangleIcon } from '@heroicons/react/16/solid';
import {
  PanelLeft,
  MessageSquareText,
  Check,
  Clock,
  ChevronDown,
  History,
  Copy,
  Trash2,
  Plus,
  Upload,
  PenLine,
} from 'lucide-react';
import { localDocuments as store, type PageDocument } from '../library/storage';
import { moveDocument, restoreOrder } from '../library/order';
import {
  documentVersion,
  makeDocument,
  starterDocs,
  readFile,
  sample,
  sampleTitle,
} from '../library/documents';
import Page, { type PageProps } from '../editor/Page';
import { Dropdown, Sidebar, useSidebarEntrance } from '../editor/Surfaces';
import { readSettings, type Settings } from '../grading/document';
import { useRevisions } from '../remix/useRevisions';
import { useDesktop } from '../remix/useDesktop';
import { editor, panels } from '../editor/messages.en-US';
import { formatMessage } from '../editor/locale';
import {
  workspace,
  problems,
  dialogTitles,
  rulePreview,
} from './messages.en-US';
import type { Mode } from './Dialog';
import { GitHubMark } from './BrandMarks';
import { DocumentList } from './DocumentList';
import { scheduleSaveStatus, type SaveStatus } from './saveStatus';
import { Connections } from './Connections';
import {
  GoogleActions,
  GoogleDiscardDialog,
  GoogleFeedback,
  GoogleMenu,
  GoogleTabs,
} from './GoogleDocs';
import { GoogleComments } from './GoogleComments';
import { useGoogleDocs } from './useGoogleDocs';

const Dialog = lazy(async () => ({
  default: (await import('./Dialog')).Dialog,
}));

const Frame = lazy(() => import('../remix/Frame'));
const RulePreview = lazy(async () => ({
  default: (await import('./RulePreview')).RulePreview,
}));
const defaults: Settings = { target: 'NORMAL', disabled: [] };
function preference<T>(name: string, fallback: T): T {
  try {
    return (
      JSON.parse(localStorage.getItem('gt-page-' + name) ?? 'null') ?? fallback
    );
  } catch {
    return fallback;
  }
}
function remember(name: string, value: unknown) {
  try {
    localStorage.setItem('gt-page-' + name, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
function outline(body: PageDocument['content']) {
  const headings: { title: string; level: number }[] = [];
  function visit(node: typeof body) {
    if (node.type === 'heading' || node.type === 'title')
      headings.push({
        title:
          node.content?.map((n: typeof body) => n.text).join('') ||
          workspace.untitledHeading,
        level: node.type === 'title' ? 1 : node.attrs?.level || 2,
      });
    else if (node.type !== 'paragraph' && node.type !== 'code_block')
      node.content?.forEach(visit);
  }
  visit(body);
  return headings;
}
function watchViewport(update: () => void) {
  window.addEventListener('resize', update);
  return () => window.removeEventListener('resize', update);
}

function usePanelWidth(panel: Panel, viewport: number) {
  const key = panel + '-width';
  const [saved, setSaved] = useState<unknown>(() => preference(key, null));
  function resize(value: number | null) {
    const next = value === null ? null : panelWidth(panel, viewport, value);
    setSaved(next);
    remember(key, next);
  }
  return [panelWidth(panel, viewport, saved), resize] as const;
}

type SaveState = { status: SaveStatus };

function SaveIndicator({ status }: SaveState) {
  const [visible, show] = useState<SaveStatus>('saved');
  useLayoutEffect(
    () => scheduleSaveStatus(visible, status, show),
    [visible, status]
  );
  return (
    <output className='save-state local-state' title={workspace.storage}>
      {visible === 'saved' ? (
        <Check size={14} />
      ) : visible === 'saving' ? (
        <Clock size={14} />
      ) : (
        <ExclamationTriangleIcon className='inline-icon' />
      )}
      {workspace.status[visible]}
    </output>
  );
}

const narrow = () => window.innerWidth < 1080;
const previewDoc = { id: 'preview', title: sampleTitle, content: sample };

export function Workspace() {
  const [statsSlot, setStatsSlot] = useState<HTMLDivElement | null>(null);
  const layout = useRef<HTMLDivElement>(null);
  const viewport = useSyncExternalStore(watchViewport, () => window.innerWidth);
  const [libraryWidth, resizeLibrary] = usePanelWidth('library', viewport);
  const [writingWidth, resizeWriting] = usePanelWidth('writing', viewport);
  const [docs, setDocs] = useState<PageDocument[]>([]);
  const manualOrder = useRef<string[] | null>(null);
  const [active, setActive] = useState('');
  const doc = docs.find((d) => d.id === active);
  const [saves, setSaves] = useState(() => new Map<string, SaveState>());
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<{ mode: Mode; id: string }>();
  const dialogDoc = dialog && docs.find((d) => d.id === dialog.id);
  const requestDelete = useCallback((id: string) => {
    setDialog({ mode: 'delete', id });
  }, []);
  const [left, setLeft] = useState(
    () => !narrow() && preference('library', true)
  );
  const [panel, setPanel] = useState(
    () => window.innerWidth >= 900 && preference('writing', true)
  );
  const [settings, setSettings] = useState<Settings>(
    () => readSettings(preference('settings', null)) ?? defaults
  );
  const [theme, setTheme] = useState(
    () => document.documentElement.dataset.theme || 'light'
  );
  const [jump, setJump] = useState<{ index: number }>();
  const [generation, reset] = useState(0);
  const enterLibrary = useSidebarEntrance(left);
  const tools = useRevisions(
    documentVersion,
    !doc || !!dialog,
    (message) => fail(message ?? problems.editor),
    settings,
    changeSettings
  );
  const { custom, saved, preview, ready, previewError, keep } = tools;
  const draft = tools.rules.preview;
  const previewing = !!preview || !!draft;
  async function finishRule(save: boolean) {
    if (!draft) return;
    const result = await tools.rules.call(
      save ? 'save_rule' : 'discard_rule_preview',
      { previewId: draft.id }
    );
    if ('error' in result) fail(result.error);
  }
  const chatgpt = useDesktop(tools.call);
  const [showNotice, setShowNotice] = useState(true);
  const warning =
    error || (showNotice && saved && !custom && problems.oldEditor);
  const upload = useRef<HTMLInputElement>(null);
  // Batchable edits from a custom frame may arrive before React has re-rendered.
  const latest = useRef(doc);
  useLayoutEffect(() => {
    latest.current = doc;
  }, [doc]);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1080px)');
    const tablet = window.matchMedia('(min-width: 900px)');
    const libraryMode = () =>
      setLeft(desktop.matches && preference('library', true));
    const writingMode = () =>
      setPanel(tablet.matches && preference('writing', true));
    desktop.addEventListener('change', libraryMode);
    tablet.addEventListener('change', writingMode);
    return () => {
      desktop.removeEventListener('change', libraryMode);
      tablet.removeEventListener('change', writingMode);
    };
  }, []);
  function fail(e: unknown) {
    setError(e instanceof Error ? e.message : String(e));
  }
  const open = useCallback((id: string) => {
    setActive(id);
    remember('active', id);
    setJump(undefined);
    setDialog(undefined);
    if (narrow()) setLeft(false);
  }, []);
  const google = useGoogleDocs(
    () => {
      setJump(undefined);
      setDialog(undefined);
      if (narrow()) setLeft(false);
    },
    (copy) => {
      setDocs((prev) => [copy, ...prev]);
      open(copy.id);
    },
    previewing
  );
  const { file, leave: leaveGoogle } = google;
  const openLocal = useCallback(
    (id: string) => {
      leaveGoogle(() => open(id));
    },
    [leaveGoogle, open]
  );
  const visibleDoc = google.page ?? doc;
  useEffect(() => {
    let canceled = false;
    async function load() {
      let list = await store.list();
      if (!list.length && !canceled) {
        list = starterDocs();
        await Promise.all(list.map((d) => store.save(d)));
      }
      if (canceled) return;
      const order = preference<unknown>('document-order', null);
      if (Array.isArray(order)) {
        list = restoreOrder(list, order);
        manualOrder.current = list.map((item) => item.id);
      }
      const first = list[0];
      if (!first) throw Error(problems.starter);
      setDocs(list);
      const saved = preference('active', '');
      setActive(list.some((d) => d.id === saved) ? saved : first.id);
    }
    load().catch(fail);
    return () => {
      canceled = true;
    };
  }, []);
  // Keep new and deleted documents in sync without writing on every keystroke.
  useEffect(() => {
    const order = manualOrder.current;
    if (
      !order ||
      (order.length === docs.length &&
        docs.every((item, i) => item.id === order[i]))
    )
      return;
    manualOrder.current = docs.map((item) => item.id);
    if (!remember('document-order', manualOrder.current)) fail(problems.order);
  }, [docs]);
  const reorder = useCallback(
    (id: string, to: number) => {
      manualOrder.current ??= [];
      remember('active', active);
      setDocs((prev) => moveDocument(prev, id, to));
    },
    [active]
  );
  useEffect(() => {
    document.title = formatMessage(workspace.pageTitle, {
      title: visibleDoc?.title || editor.untitled,
    });
  }, [visibleDoc?.title]);
  function setStatus(id: string, status: SaveStatus, write?: SaveState) {
    const entry = { status };
    setSaves((prev) => {
      // A newer edit or deletion supersedes this write for this document.
      if (write && prev.get(id) !== write) return prev;
      const next = new Map(prev);
      if (status === 'saved') next.delete(id);
      else next.set(id, entry);
      return next;
    });
    return entry;
  }
  function save(d: PageDocument) {
    const write = setStatus(d.id, 'saving');
    store
      .save(d)
      .then(() => setStatus(d.id, 'saved', write))
      .catch((e) => {
        fail(e);
        setStatus(d.id, 'unsaved', write);
      });
  }
  function add(d: PageDocument) {
    leaveGoogle(() => {
      setDocs((prev) => [d, ...prev]);
      open(d.id);
      save(d);
    });
  }
  function update(change: Parameters<PageProps['onChange']>[0]) {
    if (!doc) return;
    const next = {
      ...(latest.current?.id === doc.id ? latest.current : doc),
      ...change,
      updatedAt: Date.now(),
    };
    latest.current = next;
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? next : d)));
    save(next);
  }
  async function remove(id: string) {
    const next = docs.find((d) => d.id !== id) ?? makeDocument();
    if (docs.length === 1) await store.save(next);
    await store.remove(id);
    setStatus(id, 'saved');
    setDocs((prev) => {
      const remaining = prev.filter((d) => d.id !== id);
      return remaining.length ? remaining : [next];
    });
    if (id === active) open(next.id);
    else setDialog(undefined);
  }
  function togglePanel(show: boolean) {
    if (google.comments) google.toggleComments(false);
    setPanel(show);
    if (!narrow()) remember('writing', show);
  }
  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('gt-page-theme', next);
    } catch {
      fail(problems.theme);
    }
  }
  function changeSettings({ target, disabled }: Settings) {
    const next = { target, disabled };
    setSettings(next);
    if (!remember('settings', next)) fail(problems.rules);
  }
  const visibleBody = left ? visibleDoc?.content : undefined;
  const headings = useMemo(
    () => (visibleBody ? outline(visibleBody) : []),
    [visibleBody]
  );
  if (!doc) {
    if (!error) return null;
    return (
      <div className='startup-error' role='alert'>
        {error}
      </div>
    );
  }
  const current = google.page ?? doc;
  const title = current.title.trim() || editor.untitled;
  const pageProps: PageProps = {
    doc: current,
    onChange: file
      ? ({ content }) => {
          if (content) {
            google.setError('');
            google.session.edit(content);
          }
        }
      : update,
    linked: file && {
      source: file.merged ?? file.tab.content,
      details: file.tab.details,
      highlight: google.highlight,
      busy: !!google.busy && !!google.editable,
      readOnly: !google.editable || !!google.busy,
      canCopy: file.metadata.canCopy,
      onComment: (id) => google.toggleComments(true, id),
      anchor: google.anchor,
      onCommentSelection: google.onCommentSelection,
      onNewComment: google.canComment ? google.addComment : undefined,
      commentQuotes: google.quotes,
    },
    panel: panel && !google.comments,
    onPanel: togglePanel,
    writingWidth,
    onWritingWidth: resizeWriting,
    settings: tools.rules.settings,
    runRules: tools.rules.run,
    onSettings: changeSettings,
    jump,
  };
  const previewProps: PageProps = {
    doc: previewDoc,
    onChange: () => {},
    panel: panel && !narrow(),
    onPanel: () => {},
    writingWidth,
    onWritingWidth: () => {},
    settings: defaults,
    onSettings: () => {},
  };
  const key = current.id + ':' + generation;
  return (
    <div
      className='workspace'
      ref={layout}
      style={
        {
          '--library-width': libraryWidth + 'px',
        } as CSSProperties
      }
    >
      <header className='topbar'>
        <button
          type='button'
          className='identity'
          aria-label={workspace.refresh}
          onClick={() => {
            if (saves.size === 0 || window.confirm(workspace.confirmRefresh)) {
              window.location.reload();
            }
          }}
        >
          <img width='25' height='25' src='/gt-logo.svg' alt='' />
          gt.page
        </button>
        <button
          className='library-toggle'
          aria-label={workspace.toggleLibrary}
          title={workspace.toggleLibrary}
          onClick={() => {
            setLeft(!left);
            if (!narrow()) remember('library', !left);
          }}
        >
          <PanelLeft size={16} />
        </button>
        <div className='header-line' />
        {file && !previewing ? (
          <GoogleMenu google={google} />
        ) : !previewing ? (
          <>
            <Dropdown
              className='file-menu'
              trigger={
                <>
                  <span className='ellipsis'>{title}</span>
                  <ChevronDown size={14} />
                </>
              }
            >
              <button onClick={() => setDialog({ mode: 'rename', id: doc.id })}>
                <PenLine />
                {workspace.rename}
              </button>
              <button
                onClick={() =>
                  add(
                    makeDocument(
                      formatMessage(workspace.copyTitle, { title }),
                      doc.content
                    )
                  )
                }
              >
                <Copy />
                {workspace.duplicate}
              </button>
              <button onClick={() => upload.current?.click()}>
                <Upload />
                {workspace.importDocument}
              </button>
              <button
                onClick={() => setDialog({ mode: 'history', id: doc.id })}
              >
                <History />
                {dialogTitles.history}
              </button>
              {tools.undoAvailable && (
                <button onClick={() => keep('undo')}>
                  {workspace.undoEditor}
                </button>
              )}
              {saved && (
                <button onClick={() => keep('reset')}>
                  {workspace.restore}
                </button>
              )}
              <button className='danger' onClick={() => requestDelete(doc.id)}>
                <Trash2 />
                {editor.delete}
              </button>
            </Dropdown>
            <input
              ref={upload}
              type='file'
              accept='.txt,.json,.md'
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file)
                  readFile(file)
                    .then(add)
                    .catch(() => fail(problems.import));
                e.target.value = '';
              }}
            />
            <SaveIndicator
              key={doc.id}
              status={saves.get(doc.id)?.status ?? 'saved'}
            />
          </>
        ) : (
          <span className='preview-label'>
            {draft ? rulePreview.label : workspace.preview}
          </span>
        )}
        <div className='actions'>
          <div className='stats-slot' ref={setStatsSlot} />
          {draft ? (
            <>
              <button type='button' onClick={() => void finishRule(false)}>
                {rulePreview.discard}
              </button>
              <button
                type='button'
                className='dark-button'
                onClick={() => void finishRule(true)}
              >
                {rulePreview.keep}
              </button>
            </>
          ) : preview ? (
            <>
              <button type='button' onClick={tools.discard}>
                {workspace.discardPreview}
              </button>
              <button
                type='button'
                className='dark-button'
                title={workspace.keepNotice}
                disabled={!ready || !!previewError}
                onClick={() => keep(preview)}
              >
                {workspace.keepPreview}
              </button>
            </>
          ) : file ? (
            <GoogleActions google={google} />
          ) : (
            <button
              className='history-toggle'
              onClick={() => setDialog({ mode: 'history', id: doc.id })}
              title={dialogTitles.history}
              aria-label={dialogTitles.history}
            >
              <History size={16} />
            </button>
          )}
          {!previewing && (
            <>
              <div className='header-line' />
              <button
                aria-pressed={panel && !google.comments}
                aria-label={workspace.toggleWriting}
                title={workspace.toggleWriting}
                onClick={() => togglePanel(google.comments || !panel)}
              >
                <MessageSquareText size={16} />
              </button>
            </>
          )}
        </div>
      </header>
      {!previewing && <GoogleFeedback google={google} />}
      <div className='body'>
        {left && (
          <>
            <button
              aria-label={workspace.closeLibrary}
              className='scrim'
              onClick={() => setLeft(false)}
            />
            <Sidebar
              side='left'
              className='library'
              label={panels.library}
              enter={enterLibrary}
            >
              <button className='new-doc' onClick={() => add(makeDocument())}>
                <Plus size={16} />
                {workspace.newDocument}
              </button>
              <div className='nav-scroll'>
                <Connections
                  google={google}
                  desktop={chatgpt}
                  safe={tools.safe}
                />
                <GoogleTabs google={google} />
                <DocumentList
                  docs={docs}
                  active={file ? '' : active}
                  open={openLocal}
                  requestDelete={requestDelete}
                  reorder={reorder}
                />
                {headings.length > 0 && (
                  <nav className='outline'>
                    <h2>{workspace.outline}</h2>
                    {headings.map(({ title: label, level }, i) => (
                      <button
                        className={jump?.index === i ? 'selected' : ''}
                        style={{
                          paddingLeft: 13 + Math.max(0, level - 2) * 10,
                        }}
                        key={i}
                        onClick={() => {
                          setJump({ index: i });
                          if (narrow()) setLeft(false);
                        }}
                      >
                        <span className='ellipsis'>{label}</span>
                      </button>
                    ))}
                  </nav>
                )}
              </div>
              <div className='library-footer'>
                <div>
                  <a
                    href='https://github.com/gt-workshop/gt.page'
                    aria-label={workspace.github}
                    target='_blank'
                    rel='noopener noreferrer'
                  >
                    <GitHubMark />
                  </a>
                  <button
                    type='button'
                    className='theme-toggle'
                    onClick={toggleTheme}
                    aria-label={workspace.toggleTheme}
                    title={theme === 'light' ? workspace.dark : workspace.light}
                  >
                    <span aria-hidden='true'>
                      {theme === 'light' ? '◐' : '◑'}
                    </span>
                  </button>
                </div>
              </div>
            </Sidebar>
          </>
        )}
        {left && (
          <SidebarHandle
            panel='library'
            width={libraryWidth}
            layout={layout}
            onResize={resizeLibrary}
          />
        )}
        {/* Keep the real editor mounted behind a preview so discarding a change
            preserves the cursor, scroll position and undo stack. */}
        <div className='real-page' hidden={previewing}>
          {custom && !file ? (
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
            <Page
              key={key}
              {...pageProps}
              renderStats={(stats) =>
                !previewing && statsSlot && createPortal(stats, statsSlot)
              }
            />
          )}
        </div>
        {!previewing && google.comments && (
          <GoogleComments key={file?.doc.id} google={google} />
        )}
        {draft && (
          <Suspense fallback={null}>
            <RulePreview preview={draft} key={draft.id} />
          </Suspense>
        )}
        {preview && (
          <Suspense fallback={null}>
            <Frame
              key={preview.id}
              {...previewProps}
              theme={theme}
              build={preview}
              onReady={() => tools.setReady(true)}
              onError={tools.setPreviewError}
            />
          </Suspense>
        )}
      </div>
      {google.confirmDiscard && (
        <GoogleDiscardDialog
          title={title}
          close={() => google.setConfirmDiscard(false)}
          submit={google.discard}
        />
      )}
      {dialog && dialogDoc && (
        <Suspense fallback={null}>
          <Dialog
            mode={dialog.mode}
            doc={dialogDoc}
            close={() => setDialog(undefined)}
            remove={() => remove(dialogDoc.id)}
            apply={(patch) => {
              update(patch);
              // Renaming a file leaves the editor's selection and undo history intact.
              if (patch.content) reset((n) => n + 1);
              setDialog(undefined);
            }}
          />
        </Suspense>
      )}
      {previewError && (
        <div className='warning' role='alert'>
          {workspace.previewFailed} {previewError}{' '}
          <button onClick={tools.discard}>{workspace.discardPreview}</button>
        </div>
      )}
      {!previewError && warning && (
        <div className='warning' role='alert'>
          {warning}{' '}
          {custom && (
            <button
              onClick={() => {
                keep('reset');
                setError('');
              }}
            >
              {workspace.restore}
            </button>
          )}
          <button onClick={() => (error ? setError('') : setShowNotice(false))}>
            {workspace.dismiss}
          </button>
        </div>
      )}
    </div>
  );
}
