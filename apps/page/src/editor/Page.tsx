import { WritingNotes } from './WritingNotes';
import {
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { EditorView } from 'prosemirror-view';
import { EditorState, TextSelection } from 'prosemirror-state';
import { keymap } from 'prosemirror-keymap';
import {
  bindSelectAll,
  createPageFields,
  isBlankPage,
  replaceAllText,
  selectedImages,
} from './pageDocument';
import {
  openCopiedParagraph,
  pasteMarkdown,
  pasteSlice,
  type PasteUrl,
} from './clipboard';
import {
  baseKeymap,
  chainCommands,
  selectAll,
  toggleMark,
  setBlockType,
} from 'prosemirror-commands';
import {
  sinkListItem,
  liftListItem,
  splitListItem,
} from 'prosemirror-schema-list';
import { undo, redo } from 'prosemirror-history';
import type {
  ExternalCheck,
  Finding,
  Report,
  RuleRunner,
  Settings,
} from '../grading/document.ts';
import type { FixCard, fixSession } from './fixes.ts';
import {
  createGradingPlugin,
  updateExternalCheck,
  pendingPassages,
  updateGrading,
  issueForMark,
  resolvedIssue,
} from '../grading/index.ts';
import { Toolbar } from './Toolbar';
import { jsxKey, jsxViews, upgradeDraft, type SourceRequest } from './jsxView';
import { revealJsx } from './reveal';
import { autoLink } from './autolink';
import { imageDrag } from './imageDrag';
import { linkAt, selectedLink } from './context';
import { linkAction, linkShortcut, linkTarget, type OpenFile } from './links';
import { jumpToHeading } from './headings';
import { LinkPopover, type LinkPanel } from './LinkPopover';
import { changeFontSize, keepFontSizeOnEnter } from './fontSize';
import { Writing } from './Writing';
import {
  googleImageView,
  schema,
  type DocumentContent,
  type PageDetail,
} from './schema';
import {
  commentHighlights,
  commentQuotes,
  commentSelection,
  externalChange,
  clearHistory,
  externalUpdate,
  incomingHighlights,
  isCommentShortcut,
  type CommentQuote,
  type CommentSelection,
  undoHistory,
} from './linked';
import { editor, mdx as mdxText } from './messages.en-US.ts';
import { Loading, Modal } from './Surfaces';
import { codeHighlight } from './codeHighlight.ts';
import type { HighlightCode } from './codeBlocks.ts';

type SourceEditor = (typeof import('./MdxSource'))['MdxSource'];

// React.lazy remembers a failed import, so load it here and allow a retry.
function MdxSource(props: ComponentProps<SourceEditor>) {
  const [Editor, setEditor] = useState<SourceEditor>();
  const [attempt, setAttempt] = useState(1);
  const [failed, setFailed] = useState(0);
  useEffect(() => {
    let current = true;
    void Promise.all([import('./MdxSource'), import('./mdx.css')]).then(
      ([module]) => {
        if (current) setEditor(() => module.MdxSource);
      },
      () => {
        if (current) setFailed(attempt);
      }
    );
    return () => {
      current = false;
    };
  }, [attempt]);
  if (Editor) return <Editor {...props} />;
  if (!failed) return null;
  const loading = failed !== attempt;
  return (
    <Modal
      title={mdxText.loadFailed}
      command={loading ? <Loading>{mdxText.loading}</Loading> : mdxText.retry}
      labels={[mdxText.retry, mdxText.loading]}
      disabled={loading}
      onClose={props.close}
      onSubmit={() => setAttempt(attempt + 1)}
    >
      <p>{mdxText.loadHelp}</p>
    </Modal>
  );
}

export type PageProps = {
  // The host can place controls in its header. Isolated frames keep them
  // in the editor toolbar, next to the formatting controls.
  renderStats?: (stats: ReactNode) => ReactNode;
  doc: {
    id: string;
    title: string;
    content: DocumentContent;
    markdownUrl?: string;
  };
  writingWidth: number;
  onWritingWidth: (width: number | null) => void;
  panel: boolean;
  onPanel: (show: boolean) => void;
  onPasteUrl?: PasteUrl;
  // Set when the document's source can resolve relative links.
  onOpenLink?: OpenFile;
  onChange: (update: { title?: string; content?: DocumentContent }) => void;
  settings: Settings;
  runRules?: RuleRunner;
  externalCheck?: ExternalCheck;
  // Progress text from the moment a check is due until its results arrive.
  externalProgress?: string;
  suggestFixes?: ReturnType<typeof fixSession>;
  fixIcon?: ReactNode;
  highlightCode?: HighlightCode;
  onSettings: (s: Settings) => void;
  jump?: { index: number };
  linked?: {
    source: DocumentContent;
    // Counts discards. Each one clears the undo history.
    discards: number;
    details?: PageDetail[];
    highlight: boolean;
    busy: boolean;
    readOnly: boolean;
    canCopy: boolean;
    onComment: (id: string) => void;
    onCommentSelection?: (selection?: CommentSelection) => void;
    onNewComment?: () => void;
    commentQuotes?: readonly CommentQuote[];
    anchor?: { id: string };
  };
};

// Keep the writing prompt out of ProseMirror's document and copied text.
const placeholder = {
  '--empty-body': JSON.stringify(editor.startWriting),
} as CSSProperties;

const keys = keymap({
  'Mod-z': undo,
  'Mod-Shift-z': redo,
  'Mod-y': redo,
  'Mod-b': toggleMark(schema.marks.strong),
  'Mod-i': toggleMark(schema.marks.em),
  'Mod-u': toggleMark(schema.marks.underline),
  'Mod-Shift-,': changeFontSize('decrease'),
  'Mod-Shift-.': changeFontSize('increase'),
  'Mod-Alt-1': setBlockType(schema.nodes.heading, { level: 1 }),
  'Mod-Alt-2': setBlockType(schema.nodes.heading, { level: 2 }),
  'Mod-Alt-0': setBlockType(schema.nodes.paragraph),
  Enter: keepFontSizeOnEnter(
    chainCommands(splitListItem(schema.nodes.list_item), baseKeymap.Enter!)
  ),
  Tab: sinkListItem(schema.nodes.list_item),
  'Shift-Tab': liftListItem(schema.nodes.list_item),
});

export default function Page(props: PageProps) {
  const { doc, settings, panel, onPanel, jump } = props;
  const paper = useRef<HTMLElement>(null);
  const scrollPage = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<EditorView>();
  const [mdx, setMdx] = useState<SourceRequest>();
  const [graded, setGraded] = useState<{
    report: Report;
    doc: EditorState['doc'];
    settings: Settings;
  }>();
  const currentDoc = view?.state.doc;
  const base = graded?.report.external?.base ?? graded?.report;
  // Drop a fixed comment with the edit. Highlights keep the numbering in
  // graded.report until the next grade.
  const marked = graded?.report;
  const resolved = view && resolvedIssue(view.state);
  const report = useMemo(
    () =>
      marked && resolved && marked.issues.includes(resolved)
        ? {
            ...marked,
            issues: marked.issues.filter((issue) => issue !== resolved),
          }
        : marked,
    [marked, resolved]
  );
  const [cards, setCards] = useState<Map<Finding, FixCard>>();
  const suggest =
    props.linked?.readOnly || props.linked?.canCopy === false
      ? undefined
      : props.suggestFixes;
  const queue = useMemo(() => suggest?.(setCards), [suggest]);
  const stale = graded?.doc !== currentDoc || graded?.settings !== settings;
  useLayoutEffect(() => {
    if (!queue) return;
    return () => {
      queue.stop();
      setCards(undefined);
    };
  }, [queue]);
  useLayoutEffect(() => {
    if (base && currentDoc && !stale)
      queue?.update(currentDoc, base.issues, settings);
    else queue?.pause();
  }, [queue, base, currentDoc, settings, stale]);
  // A later check can insert a note before the one the writer selected.
  const [selected, setIssue] = useState<Finding>();
  const issue = useMemo(() => {
    if (!selected || !report) return;
    const index = report.issues.findIndex(
      ({ type, from, to }) =>
        type === selected.type && from === selected.from && to === selected.to
    );
    if (index >= 0) return index;
  }, [report, selected]);
  const selectMark = useEffectEvent(
    (view: EditorView, mark: HTMLElement | null) => {
      setIssue(mark ? marked?.issues[issueForMark(view, mark)] : undefined);
    }
  );
  const [link, setLink] = useState<LinkPanel>();
  const [emphasis, setEmphasis] = useState<TextSelection>();
  const [, redraw] = useState(0);
  const live = useRef(props);
  useLayoutEffect(() => {
    live.current = props;
  });
  const linkKey = useEffectEvent((view: EditorView, event: KeyboardEvent) => {
    if (link && event.key === 'Escape' && !event.isComposing) {
      event.preventDefault();
      setLink(undefined);
      return true;
    }
    const action = linkShortcut(event);
    if (!action) return false;
    const target = link?.target ?? linkTarget(view.state.selection);
    const open =
      target?.href && linkAction(target.href, view, props.onOpenLink);
    if (!target || (action === 'edit' ? !view.editable : !open)) return false;
    event.preventDefault();
    if (!event.repeat) {
      if (action === 'edit') setLink({ target, editing: true });
      else if (open) open();
    }
    return true;
  });
  useLayoutEffect(() => {
    const { doc, settings, linked, highlightCode } = live.current;
    const mount = body.current!;
    const initial = schema.nodeFromJSON(doc.content);
    const pageFields = createPageFields();
    function restrictCopy(_view: EditorView, event: Event) {
      if (live.current.linked?.canCopy !== false) return false;
      event.preventDefault();
      return true;
    }
    // Component controls outlive this render, so look up the latest handler.
    const openFile =
      live.current.onOpenLink &&
      ((href: string) => live.current.onOpenLink?.(href));
    const v = new EditorView(mount, {
      editable: () => !live.current.linked?.readOnly,
      nodeViews: linked
        ? { google_image: googleImageView }
        : jsxViews(setMdx, openFile, doc.markdownUrl),
      decorations: selectedImages,
      state: EditorState.create({
        schema,
        doc: initial,
        plugins: [
          keys,
          keymap(baseKeymap),
          undoHistory,
          autoLink(),
          imageDrag(),
          ...(highlightCode ? [codeHighlight(highlightCode)] : []),
          ...(linked ? [incomingHighlights(), commentHighlights()] : []),
          createGradingPlugin(
            settings,
            (report, doc, settings) => setGraded({ report, doc, settings }),
            live.current.runRules
          ),
        ],
      }),
      attributes: () => ({
        'aria-label': editor.document,
        'aria-readonly': String(!!live.current.linked?.readOnly),
        role: 'textbox',
        'aria-multiline': 'true',
        spellcheck: 'true',
      }),
      transformCopied: openCopiedParagraph,
      handleKeyDown: (view, event) =>
        linkKey(view, event) || (!linked && jsxKey(view, event, setMdx)),
      handlePaste: (view, event, slice, plain) =>
        pasteMarkdown(
          view,
          event.clipboardData,
          plain,
          !!live.current.linked,
          live.current.onPasteUrl
        ) || pasteSlice(view, slice),
      handleDOMEvents: {
        copy: restrictCopy,
        cut: restrictCopy,
        dragstart: restrictCopy,
        beforeinput: replaceAllText,
        mousedown: (_, e) => {
          // ProseMirror would otherwise select the enclosing block on Mod+click.
          if (
            e.button === 0 &&
            (e.metaKey || e.ctrlKey) &&
            (e.target as Element).closest('a')
          ) {
            e.preventDefault();
            return true;
          }
          return false;
        },
        click: (view, e) => {
          const anchor = (e.target as Element).closest('a');
          if (anchor) {
            e.preventDefault();
            // The caret may land just beyond the final glyph of the link.
            const start = view.posAtDOM(anchor, 0);
            const target = linkAt(view.state.doc.resolve(start));
            if (target) {
              if (e.metaKey || e.ctrlKey)
                linkAction(target.href, view, live.current.onOpenLink)?.();
              else if (document.getSelection()?.isCollapsed) {
                setIssue(undefined);
                setLink({ target, editing: false });
              }
            }
            return true;
          }
          // A drag can end over a highlight without intending to open a note.
          if (!document.getSelection()?.isCollapsed) return false;
          const comment = (e.target as Element).closest<HTMLElement>(
            '[data-comment]'
          )?.dataset.comment;
          if (comment && live.current.linked) {
            e.preventDefault();
            live.current.linked.onComment(comment);
            return true;
          }
          const mark = (e.target as Element).closest<HTMLElement>(
            '[data-issue]'
          );
          selectMark(view, mark);
          if (mark && !live.current.panel) live.current.onPanel(true);
          return false;
        },
      },
      dispatchTransaction(this: EditorView, tr) {
        const external = tr.getMeta(externalChange);
        if (tr.docChanged && live.current.linked?.readOnly && !external) return;
        const prev = this.state;
        const next = prev.apply(tr);
        this.updateState(next);
        if (
          tr.selectionSet &&
          next.selection.$head.depth > 1 &&
          !next.selection.eq(prev.selection)
        )
          revealJsx(this.domAtPos(next.selection.head).node);
        if (tr.docChanged) setLink(undefined);
        // A read-only anchor can move the browser selection after the click.
        else if (this.editable && !next.selection.eq(prev.selection)) {
          const target =
            !tr.getMeta('pointer') && next.selection.empty && this.hasFocus()
              ? selectedLink(next.selection)
              : undefined;
          setLink(target ? { target, editing: false } : undefined);
        }
        if (!next.selection.eq(prev.selection) || tr.docChanged)
          live.current.linked?.onCommentSelection?.(commentSelection(next));
        if (tr.selectionSet || tr.docChanged) setEmphasis(undefined);
        if (
          !next.selection.eq(prev.selection) ||
          next.storedMarks !== prev.storedMarks ||
          tr.docChanged
        )
          redraw((n) => n + 1);
        if (tr.docChanged) {
          setIssue(undefined);
          if (!external) live.current.onChange(pageFields(next.doc));
        }
      },
    });
    if (!linked) upgradeDraft(v);
    setView(v);
    linked?.onCommentSelection?.();
    function addComment(event: KeyboardEvent) {
      const start = live.current.linked?.onNewComment;
      if (!start || !isCommentShortcut(event)) return;
      // A read-only selection can leave keyboard focus on the body.
      if (
        !v.dom.contains(event.target as Node) &&
        !(
          event.target === document.body &&
          v.dom.contains(document.getSelection()?.anchorNode ?? null)
        )
      )
        return;
      event.preventDefault();
      start();
    }
    if (linked) document.addEventListener('keydown', addComment);
    // WebKit can focus the sandbox but defer caret focus until a user gesture.
    // Move focus before the browser delivers the first character.
    function focusOnTyping(event: KeyboardEvent) {
      if (
        event.target === document.body &&
        event.key !== 'Tab' &&
        event.key !== 'Escape'
      )
        v.focus();
    }
    if (!linked && isBlankPage(doc.content)) {
      v.focus();
      if (window !== window.top && !v.hasFocus())
        document.addEventListener('keydown', focusOnTyping, { once: true });
    }
    const unbind = bindSelectAll(v.dom, () => {
      v.focus();
      selectAll(v.state, v.dispatch);
    });
    return () => {
      document.removeEventListener('keydown', addComment);
      document.removeEventListener('keydown', focusOnTyping);
      unbind();
      v.destroy();
    };
  }, [doc.id]);
  const source = props.linked?.source;
  const discards = props.linked?.discards;
  const cleared = useRef(discards);
  useLayoutEffect(() => {
    if (!source || !view || view.isDestroyed) return;
    if (cleared.current !== discards) {
      cleared.current = discards;
      view.updateState(clearHistory(view.state));
      redraw((n) => n + 1);
    }
    const change = externalUpdate(
      view.state,
      schema.nodeFromJSON(source),
      live.current.linked?.highlight
    );
    if (change) view.dispatch(change);
  }, [view, source, discards]);
  useLayoutEffect(() => {
    if (view && !view.isDestroyed)
      view.setProps({ editable: () => !live.current.linked?.readOnly });
  }, [view, props.linked?.readOnly]);
  const quotes = props.linked?.commentQuotes;
  useLayoutEffect(() => {
    if (!view || view.isDestroyed) return;
    const prior = commentQuotes.getState(view.state);
    if (!prior || (!quotes && !prior.quotes.length)) return;
    view.dispatch(view.state.tr.setMeta(commentQuotes, quotes ?? []));
  }, [view, quotes]);
  const anchor = props.linked?.anchor;
  useLayoutEffect(() => {
    if (!anchor || !view || view.isDestroyed) return;
    const mark = Array.from(
      view.dom.querySelectorAll<HTMLElement>('[data-comment]')
    ).find((el) => el.dataset.comment === anchor.id);
    mark?.scrollIntoView({ block: 'center' });
  }, [view, anchor]);
  const check =
    props.linked?.canCopy === false ? undefined : props.externalCheck;
  useLayoutEffect(() => {
    if (view && !view.isDestroyed) updateExternalCheck(view, check);
  }, [view, check]);
  useEffect(() => {
    if (view && !view.isDestroyed) {
      updateGrading(view, settings);
    }
  }, [settings, view]);
  useEffect(() => {
    if (jump && view) jumpToHeading(view, jump.index);
  }, [jump, view]);
  // Only clear the selection created by the card, never a manual selection.
  const clearEmphasis = useEffectEvent(() => {
    if (view && emphasis && view.state.selection === emphasis) {
      view.dispatch(
        view.state.tr.setSelection(
          TextSelection.create(view.state.doc, emphasis.to)
        )
      );
      // ProseMirror leaves the browser selection alone while a note has focus.
      const selection = view.dom.ownerDocument.getSelection();
      if (
        selection &&
        !selection.isCollapsed &&
        view.dom.contains(selection.anchorNode)
      )
        selection.removeAllRanges();
    }
  });
  if (selected && (!panel || issue === undefined)) setIssue(undefined);
  useLayoutEffect(() => {
    if (!panel || issue === undefined) clearEmphasis();
  }, [panel, issue]);
  useLayoutEffect(() => {
    if (!emphasis || !view) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const fade = view.dom.animate(
      [{ '--match-strength': '100%' }, { '--match-strength': '0%' }],
      {
        delay: 2500,
        duration: reduced.matches ? 0 : 450,
        easing: 'ease-out',
        fill: 'forwards',
      }
    );
    fade.onfinish = () => {
      if (view.state.selection === emphasis) clearEmphasis();
    };
    return () => {
      fade.onfinish = null;
      fade.cancel();
    };
  }, [emphasis, view]);

  function select(finding?: Finding) {
    if (
      !view ||
      !finding ||
      finding.to > view.state.doc.content.size ||
      // A projected passage can cross blocks or skipped markup. It is
      // selectable only while the exact document it came from is mounted.
      (finding.spans
        ? graded?.doc !== view.state.doc
        : view.state.doc.textBetween(finding.from, finding.to) !== finding.text)
    )
      return;
    if (!panel) onPanel(true);
    setIssue(finding);
    const selection = TextSelection.create(
      view.state.doc,
      finding.from,
      finding.to
    );
    view.focus();
    view.dispatch(view.state.tr.setSelection(selection));
    setEmphasis(selection);
  }
  // Opening notes can reflow the text or shorten a narrow scroll area.
  useLayoutEffect(() => {
    const page =
      paper.current && getComputedStyle(paper.current).overflowY === 'auto'
        ? paper.current
        : scrollPage.current;
    const finding = issue === undefined ? undefined : report?.issues[issue];
    if (!view || !page || !finding || finding.to > view.state.doc.content.size)
      return;
    const bounds = page.getBoundingClientRect();
    const { top } = view.coordsAtPos(finding.from);
    const { bottom } = view.coordsAtPos(finding.to, -1);
    if (top < bounds.top || bottom > bounds.bottom) {
      const gap = Math.max(0, (bounds.height - (bottom - top)) / 2);
      page.scrollTop += top - bounds.top - gap;
    }
  }, [issue, report, view]);
  // An empty document has nothing to check, even while a scan is due.
  const passages = view && pendingPassages(view.state);
  const checking =
    check &&
    props.externalProgress &&
    passages &&
    currentDoc?.textContent.trim()
      ? {
          rule: check.rule,
          label: props.externalProgress,
          passages,
        }
      : undefined;
  const notes =
    panel && (report?.issues.length || checking) ? report : undefined;
  const stats = (
    <Writing
      report={report}
      settings={settings}
      onSettings={(next) => {
        setIssue(undefined);
        props.onSettings(next);
      }}
      select={(index) => select(report?.issues[index])}
    />
  );
  return (
    <div className='page-workspace'>
      <main className='editor-area'>
        <div className='editor-top'>
          {props.linked?.busy ? (
            <div className='toolbar-frame' />
          ) : props.linked?.readOnly ? null : view ? (
            <Toolbar
              view={view}
              linked={!!props.linked}
              canCopy={props.linked?.canCopy !== false}
              onLink={() => {
                const target = linkTarget(view.state.selection);
                if (target) setLink({ target, editing: true });
              }}
              onPasteUrl={props.onPasteUrl}
              onOpenLink={props.onOpenLink}
              onMdx={() => setMdx({ state: view.state })}
              onIssue={(index) => select(marked?.issues[index])}
            />
          ) : (
            <div className='toolbar-frame' />
          )}
          {props.renderStats ? props.renderStats(stats) : stats}
        </div>
        <div className='scroll-page' ref={scrollPage}>
          <div className='page-content' data-suggestions={panel || undefined}>
            <article
              ref={paper}
              className='paper'
              onCopyCapture={(event) => {
                if (props.linked?.canCopy === false) event.preventDefault();
              }}
            >
              {props.linked?.details
                ?.filter((d) => d.header)
                .map((entry, i) => (
                  <div className='page-detail' key={i}>
                    <b>{entry.label}</b>
                    {entry.text}
                  </div>
                ))}
              <div
                ref={body}
                className='writing-surface'
                style={placeholder}
                data-match-selected={emphasis ? true : undefined}
              />
              {props.linked?.details
                ?.filter((d) => !d.header)
                .map((entry, i) => (
                  <div className='page-detail' key={i}>
                    <b>{entry.label}</b>
                    {entry.text}
                  </div>
                ))}
            </article>
            {notes && view && (
              <WritingNotes
                report={notes}
                cards={queue ? cards : undefined}
                fixIcon={props.fixIcon}
                stale={stale}
                checking={checking}
                rules={settings.rules}
                selected={issue}
                select={(index) => select(report?.issues[index])}
                view={view}
                paper={paper}
              />
            )}
          </div>
        </div>
        {mdx && view && !view.isDestroyed && !props.linked && (
          <MdxSource
            request={mdx}
            view={view}
            close={() => setMdx(undefined)}
          />
        )}
        {link && view && !view.isDestroyed && !props.linked?.busy && (
          <LinkPopover
            key={link.target.from + '-' + link.target.to}
            view={view}
            panel={link}
            editable={!props.linked?.readOnly}
            canCopy={props.linked?.canCopy !== false}
            onEdit={() => setLink({ ...link, editing: true })}
            onDismiss={() => setLink(undefined)}
            onOpenLink={props.onOpenLink}
          />
        )}
      </main>
    </div>
  );
}
