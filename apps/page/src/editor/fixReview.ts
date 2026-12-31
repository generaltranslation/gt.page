import type { Transaction } from 'prosemirror-state';
import type { Finding, Settings } from '../grading/document.ts';
import { analyze } from '../grading/analyze.ts';
import { projectWith } from '../grading/projection.ts';

// A prose fix cannot cross blocks. The English grader starts a new sentence
// at each block boundary. Check the whole affected block, including text
// beyond the excerpt shared with ChatGPT and the neighbors of a deletion.
export function reviewProblems(
  tr: Transaction,
  issue: Finding,
  settings: Settings
) {
  const start = tr.before.resolve(issue.from).start();
  function findings(doc: Transaction['doc']) {
    const block = doc.resolve(start).parent;
    const snapshot = projectWith(block, () => []);
    return analyze({ snapshot, settings }).issues;
  }

  // Match by the mapped occurrence, not the number or kind of warnings.
  // Replacing one adverb with another must fail even if the count is flat.
  const retained = new Map<string, string | true>();
  let found = false;
  for (const old of findings(tr.before)) {
    const from = start + old.from;
    const to = start + old.to;
    if (old.type === issue.type && from === issue.from && to === issue.to) {
      found = true;
      continue;
    }
    const left = tr.mapping.map(from, 1) - start;
    const right = tr.mapping.map(to, -1) - start;
    // An existing warning that encloses the word being edited (such as a
    // hard sentence) can keep its mapped boundaries despite the new word.
    retained.set(
      old.type + ':' + left + ':' + right,
      (from < issue.from && to > issue.to) || old.text
    );
  }
  if (!found) return;
  const problems = new Set<string>();
  for (const { type, from, to, text } of findings(tr.doc)) {
    const prior = retained.get(type + ':' + from + ':' + to);
    if (prior !== true && prior !== text) problems.add(type);
  }
  return [...problems];
}
