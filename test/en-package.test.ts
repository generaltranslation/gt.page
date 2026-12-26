import assert from 'node:assert/strict';
import test from 'node:test';
import { segment } from '@gt-grader/en';
import { grade } from 'gt-grader';
import { loadDev } from '../benchmark/corpus.ts';

test('the English package and grader agree on words, sentences and original ranges', () => {
  for (const { id, text } of loadDev().rows) {
    const sentences = segment(text);
    const result = grade(text);
    assert.deepEqual(grade(text, { segmenter: segment }), result, id);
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
