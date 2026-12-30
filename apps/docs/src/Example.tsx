import { useState } from 'react';
import { issueLabels } from '@gt-grader/en-us';
import { grade } from 'gt-grader';
import { RotateCcw } from 'lucide-react';
import { DocumentTextIcon } from '@heroicons/react/16/solid';

// Paint overlapping ranges without repeating the underlying text.
function highlights(text: string, issues: ReturnType<typeof grade>['issues']) {
  const pieces = [];
  let start = 0;
  const ends = new Set(issues.flatMap(({ range }) => [range.start, range.end]));
  for (const end of [...ends].sort((a, b) => a - b)) {
    if (end === start) continue;
    const issue = issues.findLast(
      ({ range }) => range.start <= start && range.end >= end
    );
    const value = text.slice(start, end);
    pieces.push(
      issue ? (
        <mark key={start} data-issue={issue.type}>
          {value}
        </mark>
      ) : (
        value
      )
    );
    start = end;
  }
  return (
    <>
      {pieces}
      {text.slice(start)}
      {'\u200b'}
    </>
  );
}

export function Example({ sample }: { sample: string }) {
  const [text, setText] = useState(sample);
  const { score, counts, issues } = grade(text);
  const types = [...new Set(issues.map((issue) => issue.type))];
  return (
    <section aria-label='Live writing example' className='example'>
      <div className='example-bar'>
        <DocumentTextIcon width={16} height={16} aria-hidden />
        Live example
        <button
          type='button'
          onClick={() => setText(sample)}
          disabled={text === sample}
        >
          <RotateCcw size={13} />
          Reset
        </button>
      </div>
      <div className='paper'>
        <div aria-hidden='true'>{highlights(text, issues)}</div>
        <textarea
          rows={2}
          spellCheck={false}
          maxLength={1200}
          aria-label='Edit the writing sample'
          placeholder='Type a sentence…'
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <div className='stats' aria-live='polite'>
        {types.map((type) => (
          <span data-issue={type} key={type}>
            {issueLabels[type]}
            <span className='sr-only'>
              {' '}
              {issues
                .filter((issue) => issue.type === type)
                .map(({ range }) => text.slice(range.start, range.end))
                .join(', ')}
            </span>
          </span>
        ))}
        {!types.length && <span>{text ? 'No suggestions' : 'No text'}</span>}
        <b>
          {counts.words} {counts.words === 1 ? 'word' : 'words'}
          <i>·</i>Grade {score}
        </b>
      </div>
    </section>
  );
}
