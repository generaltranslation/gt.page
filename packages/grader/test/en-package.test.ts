import assert from 'node:assert/strict';
import test from 'node:test';
import { segment } from '@gt-grader/en/segmenter';
import { checkRules } from '@gt-grader/en/rules';
import { grade } from 'gt-grader';
import { loadDev } from '../benchmark/corpus.ts';

test('the English package and grader agree on words, sentences and original ranges', () => {
  for (const { id, text } of loadDev().rows) {
    const sentences = segment(text);
    const result = grade(text);
    assert.deepEqual(grade(text, { segmenter: segment }), result, id);
    assert.deepEqual(
      sentences.flatMap((sentence) => checkRules(text, sentence)),
      result.issues.filter(
        ({ type }) => type !== 'hard' && type !== 'veryHard'
      ),
      id
    );
    assert.equal(result.sentences, sentences.length, id);
    assert.equal(
      result.words,
      sentences.reduce((n, s) => n + s.words.length, 0),
      id
    );
    let cursor = 0;
    for (const sentence of sentences) {
      assert.ok(cursor <= sentence.start && sentence.end <= text.length, id);
      cursor = sentence.start;
      for (const { start, end, form } of sentence.words) {
        assert.ok(cursor <= start && start < end && end <= sentence.end, id);
        assert.equal(form.normalize('NFC'), form, id);
        cursor = end;
      }
      cursor = sentence.end;
    }
  }
});

test('the locale chooses English scoring and usage even when callers supply the splitter', () => {
  const text = 'The photon was quickly detected.';
  const english = grade(text, { segmenter: segment });
  const other = grade(text, { locale: 'fr', segmenter: segment });
  assert.equal(other.words, english.words);
  assert.equal(other.sentences, english.sentences);
  assert.ok(english.score > other.score);
  assert.deepEqual(other.issues, []);
  assert.deepEqual(
    english.issues.map((issue) => issue.type),
    ['passive', 'adverb']
  );
});
