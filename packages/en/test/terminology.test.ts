import assert from 'node:assert/strict';
import test from 'node:test';
import { segment } from '@gt-grader/en/segmenter';
import { specialistTerms } from '../dist/terminology.js';

function checkTerms(text: string, expected: string[]) {
  const actual = segment(text).flatMap(({ words }) => {
    const hits = specialistTerms(text, words);
    return words.filter((_, i) => hits[i]).map((word) => word.form);
  });
  assert.deepEqual(actual, expected, text);
}

test('ordinary words ending in -es do not inherit shorter legal terms', () => {
  checkTerms('She writes.', []);
  checkTerms('The clerk WRITES.', []);
  checkTerms('The clerk writes two writs.', ['writs']);
  checkTerms('The judge issued a writ.', ['writ']);
  checkTerms('The court issued two writs.', ['writs']);
  checkTerms('The judge writes about the writ’s effect.', ["writ's"]);
  checkTerms('They discuss torts over chocolate tortes.', ['torts']);
  checkTerms(
    'The CLI writes the results to your files so you can review them alongside your code in Git.',
    []
  );
});

test('specialist plurals and topic cues survive inflection', () => {
  checkTerms('The team uses two regexes.', ['regexes']);
  checkTerms('They replaced both gearboxes.', ['gearboxes']);
  checkTerms('The designer shared two swatches.', ['swatches']);
  checkTerms('They built two trusses.', ['trusses']);
  checkTerms('They performed two biopsies.', ['biopsies']);
  checkTerms('The table shows two indexes.', ['indexes']);
  checkTerms('The two species share a niche.', ['niche']);
});
