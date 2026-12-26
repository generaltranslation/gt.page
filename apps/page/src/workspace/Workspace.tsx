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
import { CodeBracketIcon, DocumentTextIcon } from '@heroicons/react/24/solid';
import {
  Check,
  ClipboardCopy,
  Clock,
  ChevronDown,
  History,
  Copy,
  Trash2,
  Upload,
  PenLine,
} from 'lucide-react';
import { localDocuments as store, type PageDocument } from '../library/storage';
import { documentName } from '../library/documentName';
import { moveDocument, restoreOrder } from '../library/order';
import {
  copyMdx,
  documentVersion,
  download,
  makeDocument,
  starterDocs,
  readFile,
  sample,
  sampleTitle,
} from '../library/documents';
import Page, { type PageProps } from '../editor/Page';
import { Dropdown, useSidebarEntrance } from '../editor/Surfaces';
import { readSettings, type Settings } from '../grading/document';
import { useRevisions } from '../remix/useRevisions';
import { useDesktop } from '../remix/useDesktop';
import { editor } from '../editor/messages.en-US';
import { formatMessage } from '../editor/locale';
import {
  workspace,
  problems,
  dialogTitles,
  rulePreview,
} from './messages.en-US';
import type { Mode } from './Dialog';
import { Library, OpeningWorkspace, Topbar } from './WorkspaceShell';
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
import { useGitHub } from './useGitHub';
import { GitHubMark } from './BrandMarks';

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
  const [copied, setCopied] = useState<{ id: string }>();
  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(undefined), 2000);
    return () => clearTimeout(timeout);
  }, [copied]);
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
  async function copyAsMdx(page: PageDocument) {
    try {
      await copyMdx(page);
      setError((message) => (message === problems.copyMdx ? '' : message));
      setCopied({ id: page.id });
    } catch {
      fail(problems.copyMdx);
    }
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
  const title = google.page?.title ?? (doc ? documentName(doc) : '');
  useEffect(() => {
    if (title) document.title = formatMessage(workspace.pageTitle, { title });
  }, [title]);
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
  const github = useGitHub(
    docs,
    visibleDoc,
    !!file || google.busy || previewing || !!dialog,
    open,
    add
  );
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
  const githubFeedback = github.loading ? (
    <output className='warning'>
      {formatMessage(workspace.openingGithub, { name: github.loading })}{' '}
      <button type='button' onClick={github.cancel}>
        {editor.cancel}
      </button>
    </output>
  ) : github.error ? (
    <div className='warning' role='alert'>
      {github.error}{' '}
      <button type='button' onClick={github.dismiss}>
        {workspace.dismiss}
      </button>
    </div>
  ) : null;
  if (!doc || github.starting) {
    if (!error)
      return (
        <>
          <OpeningWorkspace safe={tools.safe} />
          {githubFeedback}
        </>
      );
    return (
      <div className='startup-error' role='alert'>
        {error}
      </div>
    );
  }
  const current = google.page ?? doc;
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
      <Topbar
        onRefresh={() => {
          if (saves.size === 0 || window.confirm(workspace.confirmRefresh)) {
            window.location.reload();
          }
        }}
        onLibrary={() => {
          setLeft(!left);
          if (!narrow()) remember('library', !left);
        }}
        onHistory={() => setDialog({ mode: 'history', id: doc.id })}
        onWriting={() => togglePanel(google.comments || !panel)}
        writing={panel && !google.comments}
        previewing={previewing}
        statsRef={setStatsSlot}
        actions={
          draft ? (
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
          ) : null
        }
      >
        {file && !previewing ? (
          <GoogleMenu google={google} />
        ) : !previewing ? (
          <>
            <Dropdown
              className='file-menu'
              trigger={
                <>
                  <span className='ellipsis'>{title}</span>
                  {doc.content.attrs?.format === 'mdx' && (
                    <small>{workspace.mdx}</small>
                  )}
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
              {github.active && (
                <button
                  onClick={() =>
                    window.open(
                      github.active?.url,
                      '_blank',
                      'noopener,noreferrer'
                    )
                  }
                >
                  <GitHubMark />
                  {workspace.viewGithub}
                </button>
              )}
              <button onClick={() => void copyAsMdx(doc)}>
                <ClipboardCopy />
                {workspace.copyMdx}
              </button>
              <button
                onClick={() =>
                  download(doc, 'mdx').catch(() => fail(problems.download))
                }
              >
                <CodeBracketIcon />
                {workspace.downloadMdx}
              </button>
              <button
                onClick={() =>
                  download(doc, 'md').catch(() => fail(problems.download))
                }
              >
                <DocumentTextIcon />
                {workspace.downloadMarkdown}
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
              accept='.txt,.json,.md,.markdown,.mdx'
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
      </Topbar>
      {!previewing && <GoogleFeedback google={google} />}
      <div className='body'>
        {left && (
          <>
            <button
              aria-label={workspace.closeLibrary}
              className='scrim'
              onClick={() => setLeft(false)}
            />
            <Library
              enter={enterLibrary}
              onNew={() => add(makeDocument())}
              theme={theme}
              onTheme={toggleTheme}
            >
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
            </Library>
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
              onPasteUrl={github.onPasteUrl}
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
      {!warning &&
        !previewing &&
        !file &&
        (githubFeedback ??
          (copied?.id === doc.id && (
            <output className='warning'>{workspace.copiedMdx}</output>
          )))}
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
