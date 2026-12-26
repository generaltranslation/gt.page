import { markStyle } from '../editor/checks.ts';
import { countMessage } from '../editor/locale.ts';
import type { RuleDraft } from '../remix/ruleTools.ts';
import { rulePreview } from './messages.en-US.ts';

// A detector may yield overlapping phrases in any order. Paint each character
// just once, while still reporting the full number of matches.
function highlighted(sample: string, matches: RuleDraft['matches']) {
  const ranges: RuleDraft['matches'] = [];
  for (const match of [...matches].sort((a, b) => a.start - b.start)) {
    const last = ranges.at(-1);
    if (last && last.end > match.start)
      last.end = Math.max(last.end, match.end);
    else ranges.push({ ...match });
  }
  const parts = [];
  let cursor = 0;
  for (const { start, end } of ranges) {
    parts.push(
      sample.slice(cursor, start),
      <mark className='gt-issue' key={start}>
        {sample.slice(start, end)}
      </mark>
    );
    cursor = end;
  }
  parts.push(sample.slice(cursor));
  return parts;
}

export function RulePreview({ preview }: { preview: RuleDraft }) {
  const { rule, sample, matches } = preview;
  return (
    <main className='rule-preview' aria-label={rulePreview.label}>
      <article style={markStyle(rule.color)}>
        <h1>
          <span className='swatch' aria-hidden='true' />
          {rule.name}
        </h1>
        <p>{rule.description}</p>
        <figure>
          <figcaption>
            {rulePreview.sample}
            <output>{countMessage(matches.length, rulePreview.matches)}</output>
          </figcaption>
          <p>{highlighted(sample, matches)}</p>
        </figure>
        <details>
          <summary>{rulePreview.source}</summary>
          <pre>
            <code>{rule.source}</code>
          </pre>
        </details>
        <footer>{rulePreview.storage}</footer>
      </article>
    </main>
  );
}
