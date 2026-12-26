import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import type { EditorView } from 'prosemirror-view';
import type { Report, RuleInfo } from '../grading/document.ts';
import { markStyle, writingChecks } from './checks';
import { formatMessage } from './locale.ts';
import { writing } from './messages.en-US.ts';
import { noteSpacing } from './noteLayout';

type Props = {
  report: Report;
  rules?: RuleInfo[];
  selected?: number;
  select: (index: number) => void;
  view: EditorView;
  paper: RefObject<HTMLElement | null>;
};

export function WritingNotes({
  report,
  rules,
  selected,
  select,
  view,
  paper,
}: Props) {
  const margin = useRef<HTMLElement>(null);
  const checks = useMemo(
    () => new Map(writingChecks(rules).map((check) => [check.id, check])),
    [rules]
  );
  useLayoutEffect(() => {
    const container = margin.current!;
    const cards = Array.from(container.querySelectorAll('button'));
    function layout() {
      if (view.isDestroyed || !container.offsetWidth) return;
      const style = getComputedStyle(container);
      // A narrow editor has a scrollable stack below the text.
      if (style.overflowY === 'auto') return;
      const origin = container.getBoundingClientRect().top;
      const anchors = report.issues.map(({ from }) => {
        // Edits can shorten the document before the next report arrives.
        const pos = Math.min(from, view.state.doc.content.size);
        return Math.round(view.coordsAtPos(pos).top - origin) - 10;
      });
      const spaces = noteSpacing(
        anchors,
        cards.map((card) => card.offsetHeight),
        parseFloat(style.rowGap),
        selected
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
  }, [report, view, paper, selected]);

  useLayoutEffect(() => {
    if (selected === undefined) return;
    margin.current?.children[selected]?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  return (
    <section
      ref={margin}
      className='margin-notes'
      aria-label={writing.suggestions}
    >
      {report.issues.map(({ type, text }, index) => {
        const check = checks.get(type);
        if (!check) return null;
        return (
          <button
            type='button'
            className={'note gt-' + type}
            style={markStyle(check.color)}
            key={index}
            title={writing.show}
            aria-current={selected === index || undefined}
            onClick={() => select(index)}
          >
            <span className='note-heading'>
              <span className='swatch' />
              <strong>{check.name}</strong>
              <span className='note-quote'>
                {formatMessage(writing.match, { text })}
              </span>
            </span>
            <span className='note-advice'>{check.description}</span>
          </button>
        );
      })}
    </section>
  );
}
