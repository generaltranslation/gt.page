import { useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { defaultDifficulty } from 'gt-grader/plugins';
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
  writingChecks,
  type WritingCheck,
} from './checks';
import { countMessage, formatMessage, formatNumber } from './locale.ts';
import { editorErrors, writingErrors } from './errors.ts';
import { checkMessages, editor, writing } from './messages.en-US.ts';
import { Popover } from './Surfaces';
import type { PageProps } from './Page';
import type { IssueType } from '../grading/checks.ts';
import type { Report, Settings } from '../grading/document.ts';

type Props = Pick<PageProps, 'settings' | 'onSettings'> & {
  report: Report | undefined;
  select: (i: number) => void;
};

function focusTarget(target: HTMLElement | null) {
  target?.focus();
}

export function RuleSwatch({ check }: { check: WritingCheck }) {
  const { id, color, mark } = check;
  if (!mark)
    return <span className={'swatch gt-' + id} style={markStyle(color)} />;
  return (
    <svg
      className='rule-mark'
      aria-hidden='true'
      width='14'
      height='14'
      viewBox={mark.viewBox}
    >
      {mark.paths.map(({ fill, d }) => (
        <path key={d} fill={fill} d={d} />
      ))}
    </svg>
  );
}

const maxGrade = 18;
const presets = [
  { label: writing.accessible, hard: 8, veryHard: 12 },
  { label: writing.normal, ...defaultDifficulty },
  { label: writing.technical, hard: 14, veryHard: maxGrade },
];

export function SentenceDifficulty({
  target,
  onChange,
  focusFirst,
}: {
  target: Settings['target'];
  onChange: (target: Settings['target']) => void;
  focusFirst?: boolean;
}) {
  const id = useId();
  const { hard, veryHard } = target;
  const thresholds = [
    { key: 'hard', min: 1, max: veryHard - 1 },
    { key: 'veryHard', min: hard + 1, max: maxGrade },
  ] as const;
  const selected = presets.findIndex(
    (preset) => preset.hard === hard && preset.veryHard === veryHard
  );
  return (
    <section className='sentence-difficulty' aria-labelledby={id}>
      <div className='aside-label' id={id}>
        {writing.sentenceDifficulty}
      </div>
      <div className='difficulty-presets'>
        {presets.map(({ label, hard, veryHard }, index) => (
          <button
            key={label}
            ref={
              focusFirst && index === Math.max(0, selected)
                ? focusTarget
                : undefined
            }
            type='button'
            aria-pressed={index === selected}
            onClick={() => onChange({ hard, veryHard })}
          >
            {label}
          </button>
        ))}
      </div>
      <div
        className='difficulty-slider'
        style={
          {
            '--hard': hard,
            '--very-hard': veryHard,
            '--grades': maxGrade,
          } as CSSProperties
        }
      >
        <span className='gt-difficulty.hard' />
        <span className='gt-difficulty.veryHard' />
        {thresholds.map(({ key, min, max }) => (
          <input
            key={key}
            id={id + key}
            className={'gt-difficulty.' + key}
            type='range'
            min={min}
            max={max}
            value={target[key]}
            aria-valuetext={formatMessage(writing.fromGrade, {
              score: target[key],
            })}
            onChange={(e) =>
              onChange({ ...target, [key]: e.currentTarget.valueAsNumber })
            }
          />
        ))}
      </div>
      {thresholds.map(({ key }) => (
        <label key={key} htmlFor={id + key}>
          <span className={'swatch gt-difficulty.' + key} />
          {checkMessages[`difficulty.${key}`][0]}
          <span aria-hidden='true'>
            {formatMessage(writing.fromGrade, { score: target[key] })}
          </span>
        </label>
      ))}
    </section>
  );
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
  const [returned, setReturned] = useState(false);
  const [expanded, setExpanded] = useState<IssueType>();
  const { target, disabled, rules } = settings;
  const score = report?.score ?? 0;
  const failures = report?.ruleErrors?.length ?? 0;
  const issues = report?.issues;
  const external = report?.external?.rule;
  const groups = useMemo(() => {
    if (!issues) return [];
    const matches = new Map<IssueType, [number, ...number[]]>();
    issues.forEach(({ type }, i) => {
      const indices = matches.get(type);
      if (indices) indices.push(i);
      else matches.set(type, [i]);
    });
    return writingChecks(rules, external).flatMap((check) => {
      const indices = matches.get(check.id);
      return indices ? [{ check, indices }] : [];
    });
  }, [issues, rules, external]);
  function set(patch: Partial<Settings>) {
    onSettings({ ...settings, ...patch });
  }
  function toggle(type: IssueType) {
    set({
      disabled: disabled.includes(type)
        ? disabled.filter((d) => d !== type)
        : [...disabled, type],
    });
  }
  function toggleRow(check: WritingCheck) {
    const { id: type, name, description, color } = check;
    const enabled = !disabled.includes(type);
    const failed = enabled && report?.ruleErrors?.includes(type);
    const details = color ? id + '-' + type : undefined;
    return (
      <label key={type} className='rule-toggle'>
        <RuleSwatch check={check} />
        <span>
          {name}
          {details && (
            <span className='rule-details' id={details}>
              {description}
              {failed && <strong>{editorErrors.ruleError}</strong>}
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
          {countMessage(report.counts.words, editor.words)}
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
          setReturned(false);
          setExpanded(undefined);
        }}
      >
        <header>
          {mode === 'rules' && (
            <button
              type='button'
              aria-label={writing.back}
              onClick={() => {
                setMode('main');
                setReturned(true);
              }}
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
                  <span>{level}</span>
                </div>
                <div className='gauge' aria-hidden='true'>
                  {Array.from({ length: maxGrade }, (_, i) => (
                    <i
                      key={i}
                      style={i < score ? { backgroundColor: color } : undefined}
                    />
                  ))}
                </div>
                <div className='range'>
                  <span>{formatNumber(1)}</span>
                  <span>{formatNumber(maxGrade)}</span>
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
                    {countMessage(failures, writingErrors)}
                  </output>
                )}
                {report && !failures && groups.length === 0 && (
                  <p className='quiet'>
                    <Check size={14} /> {writing.noSuggestions}
                  </p>
                )}
                {groups.map(({ check, indices }) => {
                  const { id: type, name } = check;
                  const open = expanded === type;
                  return (
                    <div key={type}>
                      <button
                        type='button'
                        className='group-label'
                        aria-expanded={open}
                        onClick={() => setExpanded(open ? undefined : type)}
                      >
                        <RuleSwatch check={check} />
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
                <button
                  ref={returned ? focusTarget : undefined}
                  type='button'
                  onClick={() => setMode('rules')}
                >
                  <Settings2 size={16} /> {writing.manage}
                </button>
              </section>
            </>
          ) : (
            <>
              {!!rules?.length && (
                <section>
                  <div className='aside-label'>{writing.customRules}</div>
                  {rules.map(toggleRow)}
                </section>
              )}
              <SentenceDifficulty
                target={target}
                onChange={(target) => set({ target })}
                focusFirst={!rules?.length}
              />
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
