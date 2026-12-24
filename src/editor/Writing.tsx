import { useEffect, useMemo, useState } from 'react'
import {
  X,
  SlidersHorizontal,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Plus,
  Trash2,
  Check,
  Settings2,
  Pencil,
} from 'lucide-react'
import { checks } from './checks'
import type { PageProps } from './Page'
import type { Report, Rule, Settings } from '../grading/index.ts'

type Props = PageProps & {
  report: Report
  selected?: number
  select: (i: number) => void
  clear: () => void
  replace: () => void
}

export default function Writing({
  report,
  settings,
  onSettings,
  selected,
  select,
  clear,
  replace,
  onPanel,
}: Props) {
  const [mode, setMode] = useState<'main' | 'rules'>('main')
  const [draft, setDraft] = useState<Rule>()
  const { target, disabled, rules } = settings
  const { issues, score } = report
  const active = selected === undefined ? undefined : issues[selected]
  const labels = Object.keys(checks)
  const groups = useMemo(() => {
    const matches = new Map<string, number[]>()
    issues.forEach(({ type }, i) => {
      if (!matches.has(type)) matches.set(type, [])
      matches.get(type)!.push(i)
    })
    return Object.keys(checks)
      .filter((type) => matches.has(type))
      .map((type) => ({ type, indices: matches.get(type)! }))
  }, [issues])
  useEffect(() => {
    if (selected !== undefined) setMode('main')
  }, [selected])
  function set(patch: Partial<Settings>) {
    onSettings({ ...settings, ...patch })
  }
  function toggle(type: string) {
    set({
      disabled: disabled.includes(type) ? disabled.filter((d) => d !== type) : [...disabled, type],
    })
  }
  const gradeColor = score >= 14 ? '#e7674d' : score >= 10 ? '#eaa23c' : '#2c946f'
  return (
    <aside className="writing" aria-label="Writing analysis">
      <header>
        {mode === 'rules' && (
          <button
            aria-label="Back"
            onClick={() => {
              if (draft) setDraft(undefined)
              else setMode('main')
            }}
          >
            <ArrowLeft size={16} />
          </button>
        )}
        <h2>{mode === 'main' ? 'Writing' : draft ? 'Phrase rule' : 'Writing rules'}</h2>
        {mode === 'main' && (
          <button
            aria-label="Writing settings"
            title="Writing settings"
            onClick={() => setMode('rules')}
          >
            <SlidersHorizontal size={16} />
          </button>
        )}
        <button
          aria-label="Close writing analysis"
          title="Hide writing analysis"
          onClick={() => onPanel(false)}
        >
          <X size={17} />
        </button>
      </header>
      <div className="writing-scroll">
        {mode === 'main' ? (
          <>
            <section className="metrics">
              <div className="aside-label">Readability</div>
              <div className="readout">
                <strong>Grade {score || '—'}</strong>
                <span style={{ color: gradeColor }}>
                  {!score
                    ? ''
                    : score < 6
                      ? 'Very easy'
                      : score < 10
                        ? 'Easy'
                        : score < 14
                          ? 'Moderate'
                          : 'Difficult'}
                </span>
              </div>
              <div className="gauge" aria-hidden="true">
                {Array.from({ length: 18 }, (_, i) => (
                  <i key={i} style={i < score ? { backgroundColor: gradeColor } : undefined} />
                ))}
              </div>
              <div className="range">
                <span>1</span>
                <span>18</span>
              </div>
            </section>
            <section>
              <div className="aside-label row-between">
                Suggestions <span className="tally">{issues.length}</span>
              </div>
              {groups.length === 0 && (
                <p className="quiet">
                  <Check size={14} /> No suggestions right now.
                </p>
              )}
              {groups.map(({ type, indices }) => {
                const expanded = active?.type === type
                return (
                  <div className="check-type" key={type}>
                    <button
                      className="group-label"
                      aria-expanded={expanded}
                      onClick={() => (expanded ? clear() : select(indices[0]))}
                    >
                      <span className={'swatch gt-' + type} />
                      <span>{checks[type][0]}</span>
                      <span className="tally">{indices.length}</span>
                      {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </button>
                    {expanded && (
                      <div className="finding">
                        <strong>“{active.text}”</strong>
                        <p>{active.message || checks[type][1]}</p>
                        {active.replacement && (
                          <button className="dark-button" onClick={replace}>
                            Use “{active.replacement}”
                          </button>
                        )}
                        <div className="find-nav">
                          {indices.length > 1 && (
                            <>
                              <button
                                aria-label="Previous match"
                                onClick={() =>
                                  select(
                                    indices[
                                      (indices.indexOf(selected!) + indices.length - 1) %
                                        indices.length
                                    ],
                                  )
                                }
                              >
                                <ChevronLeft size={14} />
                              </button>
                              {indices.indexOf(selected!) + 1} / {indices.length}
                              <button
                                aria-label="Next match"
                                onClick={() =>
                                  select(indices[(indices.indexOf(selected!) + 1) % indices.length])
                                }
                              >
                                <ChevronRight size={14} />
                              </button>
                            </>
                          )}
                          <button className="skip" onClick={() => toggle(type)}>
                            Turn off rule
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </section>
            <section className="manage">
              <button onClick={() => setMode('rules')}>
                <Settings2 size={15} /> Manage rules
              </button>
            </section>
          </>
        ) : draft ? (
          <form
            className="phrase"
            onSubmit={(e) => {
              e.preventDefault()
              if (!draft.phrase.trim()) return
              set({
                rules: [
                  ...rules.filter((r) => r.id !== draft.id),
                  { ...draft, phrase: draft.phrase.trim() },
                ],
                disabled: disabled.filter((x) => x !== 'custom'),
              })
              setDraft(undefined)
              setMode('main')
            }}
          >
            <label>
              Flag this phrase
              <input
                autoFocus
                required
                value={draft.phrase}
                placeholder="In order to"
                onChange={(e) => setDraft({ ...draft, phrase: e.target.value })}
              />
            </label>
            <label>
              Suggest instead
              <input
                value={draft.replacement}
                placeholder="To"
                onChange={(e) => setDraft({ ...draft, replacement: e.target.value })}
              />
            </label>
            <label>
              Explanation
              <textarea
                value={draft.message}
                placeholder="Use the shorter form."
                onChange={(e) => setDraft({ ...draft, message: e.target.value })}
              />
            </label>
            <button className="dark-button" disabled={!draft.phrase.trim()}>
              Save rule
            </button>
          </form>
        ) : (
          <>
            <section className="rule-set">
              <label className="aside-label" htmlFor="target">
                Reading target
              </label>
              <select
                id="target"
                value={target}
                onChange={(e) => set({ target: e.target.value as Settings['target'] })}
              >
                <option value="ACCESSIBLE">Accessible</option>
                <option value="NORMAL">General</option>
                <option value="TECHNICAL">Technical</option>
              </select>
            </section>
            <section>
              <div className="aside-label">My phrases</div>
              {rules.map((r) => (
                <div className="rule-row" key={r.id}>
                  <button onClick={() => setDraft(r)}>
                    {r.phrase} <Pencil size={13} />
                  </button>
                  <button
                    aria-label={'Delete ' + r.phrase}
                    onClick={() => set({ rules: rules.filter((v) => v.id !== r.id) })}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              <button
                className="add-rule"
                onClick={() =>
                  setDraft({ id: crypto.randomUUID(), phrase: '', replacement: '', message: '' })
                }
              >
                <Plus size={15} /> Add phrase rule
              </button>
            </section>
            <section className="rule-set">
              <div className="aside-label">Checks</div>
              {labels
                .filter((t) => t !== 'custom' || rules.length > 0)
                .map((type) => (
                  <label key={type} className="rule-toggle">
                    <span className={'swatch gt-' + type} />
                    {checks[type][0]}
                    <input
                      type="checkbox"
                      role="switch"
                      checked={!disabled.includes(type)}
                      onChange={() => toggle(type)}
                    />
                  </label>
                ))}
            </section>
          </>
        )}
      </div>
    </aside>
  )
}
