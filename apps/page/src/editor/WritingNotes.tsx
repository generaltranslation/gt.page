import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { X } from 'lucide-react';
import type { EditorView } from 'prosemirror-view';
import type { Finding, Report, RuleInfo } from '../grading/document.ts';
import { dismissIssue, resolveIssue, type Passage } from '../grading/index.ts';
import { fixTransaction, type FixCard } from './fixes';
import { markStyle, writingChecks } from './checks';
import { formatMessage } from './locale.ts';
import { writing } from './messages.en-US.ts';
import { noteItems, noteSpacing } from './noteLayout';
import { Loading } from './Surfaces';
import { RuleSwatch } from './Writing';

type Props = {
  report: Report;
  cards?: Map<Finding, FixCard>;
  fixIcon?: ReactNode;
  stale?: boolean;
  // The host's check while its results are on the way.
  checking?: {
    rule: RuleInfo;
    label: string;
    passages?: readonly Passage[];
  };
  rules?: RuleInfo[];
  selected?: number;
  select: (index: number) => void;
  view: EditorView;
  paper: RefObject<HTMLElement | null>;
};

export function WritingNotes({
  report,
  cards,
  fixIcon,
  stale,
  checking,
  rules,
  selected,
  select,
  view,
  paper,
}: Props) {
  const margin = useRef<HTMLElement>(null);
  const external = report.external?.rule;
  const passages = checking?.passages;
  const loading = !!checking;
  const items = useMemo(
    () => noteItems(report.issues, loading, passages),
    [report.issues, loading, passages]
  );
  const current =
    selected === undefined
      ? undefined
      : items.findIndex((item) => 'issue' in item && item.issue === selected);
  const checks = useMemo(
    () =>
      new Map(writingChecks(rules, external).map((check) => [check.id, check])),
    [rules, external]
  );
  useLayoutEffect(() => {
    const container = margin.current!;
    const cards = Array.from(container.querySelectorAll<HTMLElement>('.note'));
    function layout() {
      if (view.isDestroyed || !container.offsetWidth) return;
      const style = getComputedStyle(container);
      // A narrow editor has a scrollable stack below the text.
      if (style.overflowY === 'auto') return;
      const origin = container.getBoundingClientRect().top;
      const anchors = items.map((item) => {
        const range =
          'issue' in item ? report.issues[item.issue] : item.passage;
        if (!range) return 0;
        // Edits can shorten the document before the next report arrives.
        const pos = Math.min(range.from, view.state.doc.content.size);
        return Math.round(view.coordsAtPos(pos).top - origin) - 10;
      });
      const spaces = noteSpacing(
        anchors,
        cards.map((card) => card.offsetHeight),
        parseFloat(style.rowGap),
        current
      );
      cards.forEach((card, index) => {
        card.style.setProperty('--note-space', spaces[index] + 'px');
      });
    }
    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(paper.current!);
    for (const card of cards) observer.observe(card);
    return () => observer.disconnect();
  }, [report, items, view, paper, current]);

  useLayoutEffect(() => {
    if (current === undefined) return;
    margin.current?.children[current]?.scrollIntoView({
      block: 'nearest',
    });
  }, [current]);

  return (
    <section
      ref={margin}
      className='margin-notes'
      aria-label={writing.suggestions}
    >
      {items.map((item, position) => {
        if (!('issue' in item))
          return (
            checking && (
              <CheckingNote
                key={'checking-' + position}
                checking={checking}
                passage={item.passage}
                view={view}
              />
            )
          );
        const index = item.issue;
        const issue = report.issues[index]!;
        const { type, text } = issue;
        const card = cards?.get(issue);
        const check = checks.get(type);
        if (!check) return null;
        return (
          <article
            className={'note gt-' + type}
            style={markStyle(check.color)}
            key={index}
            aria-current={selected === index || undefined}
          >
            <button
              type='button'
              className='note-select'
              title={writing.show}
              onClick={() => select(index)}
            >
              <span className='note-heading'>
                <RuleSwatch check={check} />
                <strong>{check.name}</strong>
                <span className='note-quote'>
                  {formatMessage(writing.match, { text })}
                </span>
              </span>
              <span className='note-advice'>
                {issue.advice ?? check.description}
              </span>
            </button>
            <button
              type='button'
              className='note-dismiss'
              title={writing.dismiss}
              aria-label={writing.dismiss}
              disabled={stale}
              onClick={() => {
                if (view.isDestroyed) return;
                dismissIssue(view, issue);
                view.focus();
              }}
            >
              <X size={14} aria-hidden='true' />
            </button>
            {card && (
              <SuggestedFix
                issue={issue}
                card={card}
                icon={fixIcon}
                view={view}
                stale={stale}
              />
            )}
          </article>
        );
      })}
    </section>
  );
}

function CheckingNote({
  checking: { rule, label },
  passage,
  view,
}: {
  checking: NonNullable<Props['checking']>;
  passage?: Passage;
  view: EditorView;
}) {
  // Two lines are visible, so don't copy a whole flagged page into the note.
  const text =
    passage &&
    view.state.doc.textBetween(
      passage.from,
      Math.min(passage.to, passage.from + 200),
      ' '
    );
  return (
    <div className='note note-checking' style={markStyle(rule.color)}>
      <span className='note-heading'>
        <RuleSwatch check={rule} />
        <Loading>{label}</Loading>
      </span>
      {text && (
        <span className='note-advice'>
          {formatMessage(writing.match, { text })}
        </span>
      )}
    </div>
  );
}

function SuggestedFix({
  issue,
  card,
  icon,
  view,
  stale,
}: {
  issue: Finding;
  card: FixCard;
  icon?: ReactNode;
  view: EditorView;
  stale?: boolean;
}) {
  const description = useId();
  const { fix, retry, passage } = card;
  if ('manual' in fix) {
    return (
      <button
        type='button'
        className='note-fix'
        disabled={stale}
        title={writing.requestFixHelp}
        aria-describedby={description}
        onClick={retry}
      >
        <span className='fix-request'>
          {icon}
          {writing.requestFix}
        </span>
        <span hidden id={description}>
          {writing.requestFixHelp}
        </span>
      </button>
    );
  }
  if ('pending' in fix || 'queued' in fix) {
    return (
      <output className='note-fix fix-status'>
        <span className='fix-loading'>
          {icon}
          <Loading>
            {'queued' in fix
              ? writing.fixQueued
              : fix.saved
                ? writing.findingSaved
                : fix.reviewing
                  ? writing.reviewing
                  : writing.fixing}
          </Loading>
        </span>
      </output>
    );
  }
  if ('error' in fix) {
    return (
      <div className='note-fix'>
        <p>{fix.error}</p>
        <button type='button' disabled={stale} onClick={retry}>
          {writing.retry}
        </button>
      </div>
    );
  }
  if (fix.replacement === null || stale) return null;
  const { original, replacement } = fix;
  const { state } = view;
  function apply() {
    // Another fix can dispatch before React has removed this button.
    if (view.isDestroyed || !view.editable || view.state.doc !== state.doc)
      return;
    const tr = fixTransaction(
      view.state,
      issue,
      passage,
      replacement,
      original
    );
    if (!tr) return;
    view.dispatch(resolveIssue(tr, issue));
    view.focus();
  }
  return (
    <button
      type='button'
      className='note-fix'
      aria-label={writing.apply}
      aria-describedby={description}
      onClick={apply}
    >
      <span className='fix-heading'>
        {icon}
        <strong>{writing.suggestedFix}</strong>
        <span className='fix-apply'>{writing.apply}</span>
      </span>
      <span id={description}>
        {original && (
          <>
            <span className='fix-status'>
              {formatMessage(writing.replaceText, { text: original })}
            </span>{' '}
          </>
        )}
        <span className='fix-replacement'>
          {replacement ||
            formatMessage(writing.removeText, { text: issue.text })}
        </span>
      </span>
    </button>
  );
}
