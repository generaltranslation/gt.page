import { useId, useMemo, useRef, useState } from 'react';
import {
  X,
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Settings2,
} from 'lucide-react';
import {
  builtInChecks,
  markStyle,
  readingTargets,
  writingChecks,
  type WritingCheck,
} from './checks';
import { countMessage, formatMessage, formatNumber } from './locale.ts';
import { editor, writing } from './messages.en-US.ts';
import { Picker, Popover } from './Surfaces';
import type { PageProps } from './Page';
import type { Report, Settings } from '../grading/document.ts';

type Props = Pick<PageProps, 'settings' | 'onSettings'> & {
  report: Report | undefined;
  select: (i: number) => void;
};

function focusTarget(target: HTMLElement | null) {
  target?.focus();
}

function readability(score: number) {
  if (!score) return { color: 'var(--subtle)', level: '' };
  if (score >= 14) return { color: '#e7674d', level: writing.difficult };
  if (score >= 10) return { color: '#eaa23c', level: writing.moderate };
  return {
    color: '#2c946f',
    level: score < 6 ? writing.veryEasy : writing.easy,
  };
}

export function Writing({ report, settings, onSettings, select }: Props) {
  const id = useId();
  const popup = useRef<HTMLElement>(null);
  const [mode, setMode] = useState<'main' | 'rules'>('main');
  const [expanded, setExpanded] = useState<string>();
  const { target, disabled, rules } = settings;
  const score = report?.score ?? 0;
  const failures = report?.ruleErrors?.length ?? 0;
  const issues = report?.issues;
  const groups = useMemo(() => {
    if (!issues) return [];
    const matches = new Map<string, [number, ...number[]]>();
    issues.forEach(({ type }, i) => {
      const indices = matches.get(type);
      if (indices) indices.push(i);
      else matches.set(type, [i]);
    });
    return writingChecks(rules).flatMap((check) => {
      const indices = matches.get(check.id);
      return indices ? [{ check, indices }] : [];
    });
  }, [issues, rules]);
  function set(patch: Partial<Settings>) {
    onSettings({ ...settings, ...patch });
  }
  function toggle(type: string) {
    set({
      disabled: disabled.includes(type)
        ? disabled.filter((d) => d !== type)
        : [...disabled, type],
    });
  }
  function toggleRow({ id: type, name, description, color }: WritingCheck) {
    const enabled = !disabled.includes(type);
    const failed = enabled && report?.ruleErrors?.includes(type);
    const details = color ? id + '-' + type : undefined;
    return (
      <label key={type} className='rule-toggle'>
        <span className={'swatch gt-' + type} style={markStyle(color)} />
        <span>
          {name}
          {details && (
            <span className='rule-details' id={details}>
              {description}
              {failed && <strong>{writing.ruleError}</strong>}
            </span>
          )}
        </span>
        <input
          ref={type === rules?.[0]?.id ? focusTarget : undefined}
          type='checkbox'
          role='switch'
          aria-label={name}
          aria-describedby={details}
          checked={enabled}
          aria-checked={enabled}
          onChange={() => toggle(type)}
        />
      </label>
    );
  }
  const { color, level } = readability(score);
  const grade = formatMessage(writing.grade, { score: score || '—' });
  const label = score
    ? formatMessage(writing.indicator, { grade, level })
    : writing.readability;
  return (
    <div className='doc-stats' inert={!report}>
      {report && (
        <span className='word-count'>
          {countMessage(report.words, editor.words)}
        </span>
      )}
      <button
        type='button'
        className='grade-button'
        popoverTarget={id}
        aria-label={label}
        title={label}
      >
        <i aria-hidden='true' style={{ backgroundColor: color }} />
        <span className='grade-label'>
          {score ? grade : writing.readability}
        </span>
        <span className='grade-compact'>
          {score ? formatNumber(score) : '—'}
        </span>
        <ChevronDown size={14} />
      </button>
      <Popover
        className='writing'
        id={id}
        ref={popup}
        aria-label={writing.analysis}
        onDismiss={() => {
          setMode('main');
          setExpanded(undefined);
        }}
      >
        <header className={mode === 'main' ? 'readability-header' : undefined}>
          {mode === 'rules' && (
            <button
              type='button'
              aria-label={writing.back}
              onClick={() => setMode('main')}
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <h2>{mode === 'main' ? writing.readability : writing.rules}</h2>
          <button
            type='button'
            aria-label={writing.close}
            popoverTarget={id}
            popoverTargetAction='hide'
          >
            <X size={16} />
          </button>
        </header>
        <div className='writing-scroll' key={mode}>
          {mode === 'main' ? (
            <>
              <section className='metrics'>
                <div className='readout'>
                  <strong>{report && grade}</strong>
                  <span style={{ color }}>{level}</span>
                </div>
                <div className='gauge' aria-hidden='true'>
                  {Array.from({ length: 18 }, (_, i) => (
                    <i
                      key={i}
                      style={i < score ? { backgroundColor: color } : undefined}
                    />
                  ))}
                </div>
                <div className='range'>
                  <span>{formatNumber(1)}</span>
                  <span>{formatNumber(18)}</span>
                </div>
              </section>
              <section>
                <div className='aside-label row-between'>
                  {writing.suggestions}
                  {issues && (
                    <span className='tally'>{formatNumber(issues.length)}</span>
                  )}
                </div>
                {failures > 0 && (
                  <output className='quiet'>
                    {countMessage(failures, writing.ruleErrors)}
                  </output>
                )}
                {report && !failures && groups.length === 0 && (
                  <p className='quiet'>
                    <Check size={14} /> {writing.noSuggestions}
                  </p>
                )}
                {groups.map(({ check: { id: type, name, color }, indices }) => {
                  const open = expanded === type;
                  return (
                    <div key={type}>
                      <button
                        type='button'
                        className='group-label'
                        aria-expanded={open}
                        onClick={() => setExpanded(open ? undefined : type)}
                      >
                        <span
                          className={'swatch gt-' + type}
                          style={markStyle(color)}
                        />
                        <span>{name}</span>
                        <span className='tally'>
                          {formatNumber(indices.length)}
                        </span>
                        {open ? (
                          <ChevronDown size={14} />
                        ) : (
                          <ChevronRight size={14} />
                        )}
                      </button>
                      {open &&
                        issues &&
                        indices.map((index) => (
                          <button
                            type='button'
                            className='match-link'
                            key={index}
                            title={writing.show}
                            onClick={() => {
                              popup.current?.hidePopover();
                              select(index);
                            }}
                          >
                            {formatMessage(writing.match, {
                              text: issues[index]!.text,
                            })}
                          </button>
                        ))}
                    </div>
                  );
                })}
              </section>
              <section className='manage'>
                <button type='button' onClick={() => setMode('rules')}>
                  <Settings2 size={16} /> {writing.manage}
                </button>
              </section>
            </>
          ) : (
            <>
              <section>
                <div className='aside-label'>{writing.customRules}</div>
                {rules?.length ? (
                  rules.map(toggleRow)
                ) : (
                  <p className='rule-details'>{writing.customHint}</p>
                )}
              </section>
              <section>
                <label className='aside-label' htmlFor='target'>
                  {writing.readingTarget}
                </label>
                <Picker
                  id='target'
                  ref={rules?.length ? undefined : focusTarget}
                  value={target}
                  options={readingTargets}
                  onChange={(e) =>
                    set({ target: e.target.value as Settings['target'] })
                  }
                />
              </section>
              <section>
                <div className='aside-label'>{writing.checks}</div>
                {builtInChecks.map(toggleRow)}
              </section>
            </>
          )}
        </div>
      </Popover>
    </div>
  );
}
