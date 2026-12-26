import assert from 'node:assert/strict';
import test from 'node:test';
import { Grader } from 'gt-grader';

test('English variants reuse the English sentence and usage rules', () => {
  const text = 'Dr. Roy arrived early. The bag was left by the door.';
  const expected = new Grader().grade(text);
  for (const locale of ['en', 'en-GB', 'EN-us']) {
    assert.deepEqual(new Grader({ locale }).grade(text), expected);
  }
});

test('other languages use native sentence and word boundaries', () => {
  const japanese = new Grader({ locale: 'ja' }).grade(
    '日本です。明日は雨です！'
  );
  assert.equal(japanese.sentences, 2);
  assert.ok(japanese.words > japanese.sentences);
  assert.ok(japanese.score > 0);

  const arabic = new Grader({ locale: 'ar-EG' }).grade('أين أنت؟ هنا ٤٢ كلمة.');
  assert.equal(arabic.sentences, 2);
  assert.equal(arabic.words, 5);
});

test('line boundaries, normalization and emoji filtering survive locale changes', () => {
  const grader = new Grader({ locale: 'fr' });
  const text = '  Café  \r\n  déjà vu\u2028🙂\n   42  ';
  const result = grader.grade(text);
  assert.equal(result.sentences, 3);
  assert.equal(result.words, 4);
  assert.equal(result.letters, 10);
  assert.deepEqual(grader.grade(text.normalize('NFD')), result);
  assert.equal(grader.grade('1️⃣ 👩‍🔬 …').score, 0);
  assert.equal(grader.grade('2️⃣42').words, 1);
});

test('an unsupported ICU locale can still process text without English style rules', () => {
  const text = 'The book was quickly read.';
  for (const locale of ['es-MX', 'qaa']) {
    const grader = new Grader({ locale });
    const result = grader.grade(text);
    assert.equal(result.words, 5);
    assert.deepEqual(result.issues, []);
    assert.deepEqual(grader.grade(text), result);
  }
});

test('difficulty findings keep original UTF-16 offsets across lines and accents', () => {
  const sentence = 'Tre\u0300s ' + 'loin '.repeat(92) + 'ici !';
  const prefix = '🙂 Bonjour.\r\n  ';
  const text = prefix + sentence + '  \u2028 Encore.';
  const { issues } = new Grader({ locale: 'fr-FR' }).grade(text);
  assert.deepEqual(issues, [
    {
      type: 'veryHard',
      start: prefix.length,
      end: prefix.length + sentence.length,
    },
  ]);
});
