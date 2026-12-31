import { workspaceErrors as problems } from './errors';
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
  ArrowUpRight,
  Check,
  ClipboardCopy,
  Clock,
  ChevronDown,
  FolderInput,
  History,
  Copy,
  Trash2,
  Upload,
  PenLine,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import { localDocuments as store, type PageDocument } from '../library/storage';
import { documentName } from '../library/documentName';
import { moveDocument, restoreOrder } from '../library/order';
import { moveToFolder, readFolders, type Folder } from '../library/folders';
import {
  copyMdx,
  documentFormat,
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
import type { Settings } from '../grading/document';
import { defaultSettings, readSettings } from '../library/settings';
import { useRevisions } from '../remix/useRevisions';
import { useDesktop } from '../remix/useDesktop';
import { editor } from '../editor/messages.en-US';
import { libraryErrors } from '../library/errors';
import {
  formatMessage,
  locale,
  UserError,
  userMessage,
} from '../editor/locale';
import {
  workspace,
  dialogTitles,
  folders as folderText,
  rulePreview,
} from './messages.en-US';
import type { Mode } from './Dialog';
import { Library, OpeningWorkspace, Topbar } from './WorkspaceShell';
import { DocumentTree } from './DocumentTree';
import { FolderDialog } from './FolderDialog';
import { scheduleSaveStatus, type SaveStatus } from './saveStatus';
import { Connections } from './Connections';
import {
  GoogleActions,
  GoogleDiscardDialog,
  GoogleFeedback,
  GoogleMenu,
} from './GoogleDocs';
import { GoogleComments } from './GoogleComments';
import { useGoogleDocs } from './useGoogleDocs';
import { createIntegrations } from '../library/integrations';
import { headingIndex } from '../editor/headings';
import { useDocumentLinks } from './useDocumentLinks';
import { DocumentLinkDialog } from './DocumentLinkDialog';
import { GitHubMark } from './BrandMarks';
import { highlightCode } from './highlightCode';

const Dialog = lazy(async () => ({
  default: (await import('./Dialog')).Dialog,
}));
const GitHubConnect = lazy(async () => ({
  default: (await import('./GitHubDialog')).GitHubConnect,
}));
const GitHubDialog = lazy(async () => ({
  default: (await import('./GitHubDialog')).GitHubDialog,
}));

const Frame = lazy(() => import('../remix/Frame'));
const RulePreview = lazy(async () => ({
  default: (await import('./RulePreview')).RulePreview,
}));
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
  const [folders, setFolders] = useState<Folder[]>([]);
  const initialFolders = useRef(folders);
  useEffect(() => {
    if (
      folders !== initialFolders.current &&
      !remember('document-folders', folders)
    )
      setError(problems.folders);
  }, [folders]);
  const [copied, setCopied] = useState<{ id: string }>();
  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(undefined), 2000);
    return () => clearTimeout(timeout);
  }, [copied]);
  const [dialog, setDialog] = useState<{
    mode: Mode | 'commit' | 'move';
    id: string;
  }>();
  const [integrations] = useState(createIntegrations);
  const dialogDoc = dialog && docs.find((d) => d.id === dialog.id);
  const requestDocument = useCallback(
    (mode: 'delete' | 'rename', id: string) => {
      setDialog({ mode, id });
    },
    []
  );
  const [left, setLeft] = useState(
    () => !narrow() && preference('library', true)
  );
  const [panel, setPanel] = useState(
    () => window.innerWidth >= 900 && preference('writing', true)
  );
  const [settings, setSettings] = useState<Settings>(
    () => readSettings(preference('settings', null)) ?? defaultSettings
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
    setError,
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
    if ('error' in result && typeof result.error === 'string')
      setError(result.error);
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
    const libraryMode = () => {
      // Closing the library would close a dialog opened from it.
      if (!document.querySelector('dialog:modal'))
        setLeft(desktop.matches && preference('library', true));
    };
    const writingMode = () =>
      setPanel(tablet.matches && preference('writing', true));
    desktop.addEventListener('change', libraryMode);
    tablet.addEventListener('change', writingMode);
    return () => {
      desktop.removeEventListener('change', libraryMode);
      tablet.removeEventListener('change', writingMode);
    };
  }, []);
  async function copyAsMdx(page: PageDocument) {
    try {
      await copyMdx(page);
      setError((message) => (message === problems.copyMdx ? '' : message));
      setCopied({ id: page.id });
    } catch (error) {
      setError(userMessage(error, problems.copyMdx));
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
    integrations.googleDocs,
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
      if (!first) throw new UserError(problems.starter);
      initialFolders.current = readFolders(
        preference('document-folders', null),
        list
      );
      setFolders(initialFolders.current);
      setDocs(list);
      const saved = preference('active', '');
      setActive(list.some((d) => d.id === saved) ? saved : first.id);
    }
    load().catch((e: unknown) => {
      if (!canceled) setError(userMessage(e, libraryErrors.access));
    });
    return () => {
      canceled = true;
    };
  }, []);
  // A first drop can change folders without changing the global file order.
  useEffect(() => {
    const order = manualOrder.current;
    if (
      !order ||
      (order.length === docs.length &&
        docs.every((item, i) => item.id === order[i]))
    )
      return;
    manualOrder.current = docs.map((item) => item.id);
    if (!remember('document-order', manualOrder.current))
      setError(problems.order);
  }, [docs, folders]);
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
  const setStatus = useCallback(
    (id: string, status: SaveStatus, write?: SaveState) => {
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
    },
    []
  );
  const save = useCallback(
    (d: PageDocument) => {
      const write = setStatus(d.id, 'saving');
      store
        .save(d)
        .then(() => setStatus(d.id, 'saved', write))
        .catch((e) => {
          setError(userMessage(e, problems.save));
          setStatus(d.id, 'unsaved', write);
        });
    },
    [setStatus]
  );
  const add = useCallback(
    (d: PageDocument, path = '') => {
      leaveGoogle(() => {
        if (path) setFolders((prev) => moveToFolder(prev, d.id, path));
        setDocs((prev) => [d, ...prev]);
        open(d.id);
        save(d);
      });
    },
    [leaveGoogle, open, save]
  );
  const links = useDocumentLinks(
    integrations,
    docs,
    doc,
    google.busy || previewing || !!dialog,
    open,
    add,
    google.opened,
    (target, hash) => {
      const titles = outline(target.content).map((heading) => heading.title);
      const index = headingIndex(titles, hash);
      if (index >= 0) setJump({ index });
    }
  );
  const github = links.active?.provider === 'github' ? links.active : undefined;
  function update(
    change: Partial<Pick<PageDocument, 'content' | 'title' | 'githubSource'>>,
    target = doc
  ) {
    if (!target) return;
    const next = {
      ...(latest.current?.id === target.id ? latest.current : target),
      ...change,
      updatedAt: Date.now(),
    };
    if (target.id === active) latest.current = next;
    setDocs((prev) => prev.map((d) => (d.id === target.id ? next : d)));
    save(next);
  }
  async function openLatest(content: PageDocument['content'], source: string) {
    if (!doc) return;
    const copy = makeDocument(
      formatMessage(workspace.copyTitle, { title }),
      doc.content
    );
    // Save a separate copy before replacing the linked draft.
    await store.save(copy);
    setDocs((prev) => [copy, ...prev]);
    update({ content, githubSource: source });
    reset((n) => n + 1);
    setDialog(undefined);
  }
  async function remove(id: string) {
    const next = docs.find((d) => d.id !== id) ?? makeDocument();
    if (docs.length === 1) await store.save(next);
    await store.remove(id);
    setStatus(id, 'saved');
    setFolders((prev) =>
      prev.some((folder) => folder.files.includes(id))
        ? moveToFolder(prev, id, '')
        : prev
    );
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
      setError(problems.theme);
    }
  }
  function changeSettings({ target, disabled }: Settings) {
    const next = { target, disabled };
    setSettings(next);
    if (!remember('settings', next)) setError(problems.rules);
  }
  const visibleBody = left ? visibleDoc?.content : undefined;
  const headings = useMemo(
    () => (visibleBody ? outline(visibleBody) : []),
    [visibleBody]
  );
  const { prompt } = links;
  const linkFeedback =
    prompt?.kind === 'authorize' && prompt.provider === 'github' ? (
      <Suspense fallback={null}>
        <GitHubConnect
          url={prompt.url}
          opening={prompt.message}
          access='private'
          integration={integrations.github}
          onConnected={prompt.proceed}
          close={links.cancel}
        />
      </Suspense>
    ) : prompt?.kind === 'prompt' ? (
      <DocumentLinkDialog prompt={prompt} close={links.cancel} />
    ) : links.loading ? (
      <output className='warning'>
        {links.loading}{' '}
        <button type='button' onClick={links.cancel}>
          {editor.cancel}
        </button>
      </output>
    ) : links.error ? (
      <div className='warning' role='alert'>
        {links.error}{' '}
        <button type='button' onClick={links.dismiss}>
          {workspace.dismiss}
        </button>
      </div>
    ) : null;
  if (!doc || links.starting) {
    if (!error)
      return (
        <>
          <OpeningWorkspace safe={tools.safe} />
          {linkFeedback}
        </>
      );
    return (
      <div className='startup-error' role='alert'>
        {error}
      </div>
    );
  }
  const format = documentFormat(doc, github?.name);
  const current = google.page ?? doc;
  const pageProps: PageProps = {
    doc: current,
    highlightCode,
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
      discards: google.discards,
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
    highlightCode,
    onChange: () => {},
    panel: panel && !narrow(),
    onPanel: () => {},
    writingWidth,
    onWritingWidth: () => {},
    settings: defaultSettings,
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
        onCommit={
          github && !previewing && !file
            ? () => setDialog({ mode: 'commit', id: doc.id })
            : undefined
        }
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
                  {format && <small>{workspace[format]}</small>}
                  <ChevronDown size={14} />
                </>
              }
            >
              <button onClick={() => setDialog({ mode: 'rename', id: doc.id })}>
                <PenLine />
                {workspace.rename}
              </button>
              {folders.length > 0 && (
                <button onClick={() => setDialog({ mode: 'move', id: doc.id })}>
                  <FolderInput />
                  {folderText.move}
                </button>
              )}
              <button
                onClick={() =>
                  add(
                    {
                      ...makeDocument(
                        formatMessage(workspace.copyTitle, { title }),
                        doc.content
                      ),
                      importFormat: format,
                    },
                    folders.find((folder) => folder.files.includes(doc.id))
                      ?.path
                  )
                }
              >
                <Copy />
                {workspace.duplicate}
              </button>
              <hr />
              <button onClick={() => upload.current?.click()}>
                <Upload />
                {workspace.importDocument}
              </button>
              {github && (
                <button
                  onClick={() =>
                    window.open(github.url, '_blank', 'noopener,noreferrer')
                  }
                >
                  <GitHubMark />
                  {workspace.viewGithub}
                  <ArrowUpRight />
                </button>
              )}
              <button onClick={() => void copyAsMdx(doc)}>
                <ClipboardCopy />
                {workspace.copyMdx}
              </button>
              <button
                onClick={() =>
                  download(doc, 'mdx').catch((error: unknown) =>
                    setError(userMessage(error, problems.download))
                  )
                }
              >
                <CodeBracketIcon />
                {workspace.downloadMdx}
              </button>
              <button
                onClick={() =>
                  download(doc, 'md').catch((error: unknown) =>
                    setError(userMessage(error, problems.download))
                  )
                }
              >
                <DocumentTextIcon />
                {workspace.downloadMarkdown}
              </button>
              <hr />
              <button
                onClick={() => setDialog({ mode: 'history', id: doc.id })}
              >
                <History />
                {dialogTitles.history}
              </button>
              {tools.undoAvailable && (
                <button onClick={() => keep('undo')}>
                  <Undo2 />
                  {workspace.undoEditor}
                </button>
              )}
              {saved && (
                <button onClick={() => keep('reset')}>
                  <RotateCcw />
                  {workspace.restore}
                </button>
              )}
              <hr />
              <button
                className='danger'
                onClick={() => requestDocument('delete', doc.id)}
              >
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
                    .catch(() => setError(problems.import));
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
              <DocumentTree
                docs={docs}
                active={file ? '' : active}
                google={file ? google : undefined}
                open={openLocal}
                add={add}
                request={requestDocument}
                reorder={reorder}
                folders={folders}
                saveFolders={setFolders}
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
          {custom && !file && doc.githubAccess !== 'private' ? (
            <Suspense fallback={null}>
              <Frame
                key={key + custom.id}
                {...pageProps}
                theme={theme}
                build={custom}
                onReady={() => {}}
                onError={setError}
              />
            </Suspense>
          ) : (
            <Page
              key={key}
              {...pageProps}
              onPasteUrl={file ? undefined : links.onPasteUrl}
              onOpenLink={file ? undefined : links.onOpenLink}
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
      {dialog?.mode === 'commit' && github && (
        <Suspense fallback={null}>
          <GitHubDialog
            doc={doc}
            file={github}
            integration={integrations.github}
            close={() => setDialog(undefined)}
            committed={(githubSource) => update({ githubSource })}
            openLatest={openLatest}
          />
        </Suspense>
      )}
      {dialogDoc && dialog.mode === 'move' && (
        <FolderDialog
          action={{
            mode: 'move',
            path:
              folders.find(({ files }) => files.includes(dialogDoc.id))?.path ??
              '',
            file: { id: dialogDoc.id, title: documentName(dialogDoc) },
          }}
          folders={folders.toSorted((a, b) =>
            a.path.localeCompare(b.path, locale, { numeric: true })
          )}
          close={() => setDialog(undefined)}
          save={setFolders}
          move={(id, path) => {
            setFolders((prev) => moveToFolder(prev, id, path));
            setDialog(undefined);
          }}
        />
      )}
      {dialog &&
        dialogDoc &&
        dialog.mode !== 'commit' &&
        dialog.mode !== 'move' && (
          <Suspense fallback={null}>
            <Dialog
              mode={dialog.mode}
              doc={dialogDoc}
              close={() => setDialog(undefined)}
              remove={() => remove(dialogDoc.id)}
              apply={(patch) => {
                update(patch, dialogDoc);
                // Renaming a file leaves the editor's selection and undo history intact.
                if (patch.content) reset((n) => n + 1);
                setDialog(undefined);
              }}
            />
          </Suspense>
        )}
      {previewError && (
        <div className='warning' role='alert'>
          {previewError}{' '}
          <button onClick={tools.discard}>{workspace.discardPreview}</button>
        </div>
      )}
      {!warning &&
        !previewing &&
        !file &&
        (linkFeedback ??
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
