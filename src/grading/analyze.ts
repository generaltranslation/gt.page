import { grade } from 'gt-grader'
import type { Finding, Report, Request, Rule } from './document.ts'

function* findPhrases(text: string, rules: Rule[]) {
  for (const [index, rule] of rules.entries()) {
    const phrase = rule.phrase.trim()
    if (!phrase) continue
    const literal = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '[\\p{Zs}\\t]+')
    const start = /^[\p{L}\p{M}\p{N}_]/u.test(phrase) ? '(?<![\\p{L}\\p{M}\\p{N}_])' : ''
    const end = /[\p{L}\p{M}\p{N}_]$/u.test(phrase) ? '(?![\\p{L}\\p{M}\\p{N}_])' : ''
    for (const match of text.matchAll(new RegExp(start + literal + end, 'giu'))) {
      yield { type: 'custom:' + index, start: match.index, end: match.index + match[0].length }
    }
  }
}

export function analyze({ snapshot: { text, runs }, settings }: Request): Report {
  const disabled = new Set(settings.disabled)
  const { issues, ...stats } = grade(text, {
    target: settings.target,
    detectors:
      disabled.has('custom') || !settings.rules.length
        ? []
        : [(source) => findPhrases(source, settings.rules)],
  })

  // gt-grader emits sorted ranges and never crosses a line break. Advancing
  // one cursor handles overlapping and repeated findings in linear time.
  let cursor = 0
  const findings: Finding[] = []
  for (const { start, end, type } of issues) {
    if (disabled.has(type)) continue
    while (cursor + 1 < runs.length && runs[cursor + 1]!.start <= start) cursor++
    const run = runs[cursor]!
    const from = run.pos + start - run.start
    const issue = { from, to: from + end - start, text: text.slice(start, end) }
    if (type.startsWith('custom:')) {
      const rule = settings.rules[Number(type.slice(7))]!
      findings.push({
        ...issue,
        type: 'custom',
        message: rule.message,
        replacement: rule.replacement,
      })
    } else {
      findings.push({ ...issue, type })
    }
  }
  return { ...stats, issues: findings }
}
