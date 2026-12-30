import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Grader as CoreGrader,
  defineSegmenter,
  type TextRange,
} from '@gt-grader/core';
import { enUS } from '@gt-grader/en';
import { Grader, grade } from 'gt-grader';
import { defaultPlugins, definePlugin, passages } from 'gt-grader/plugins';

const whole = definePlugin<{ unit: null }>()({
  name: 'whole',
  mode: 'sync',
  scope: passages({ minWords: 8, targetWords: 30 }),
  run: ({ range }) => [{ type: 'unit', range }],
});
const lines = definePlugin<{ mark: null }>()({
  name: 'lines',
  mode: 'sync',
  scope: 'paragraph',
  run: ({ text }) =>
    Array.from(text.matchAll(/[a!]/g), ({ index }) => ({
      type: 'mark' as const,
      range: { start: index, end: index + 1 },
    })),
});
// Numbers are not words here, so some opaque ranges sit between sentences.
const sparse = defineSegmenter(function* (text) {
  for (const line of text.matchAll(/[^\r\n\v\f\u0085\u2028\u2029]+/gu)) {
    const words = Array.from(line[0].matchAll(/[a-z]+/g), (match) => ({
      start: line.index + match.index,
      end: line.index + match.index + match[0].length,
    }));
    if (words.length)
      yield { start: line.index, end: line.index + line[0].length, words };
  }
});
const graders = {
  bundled: new Grader(),
  plugins: new Grader({ plugins: [...defaultPlugins, lines] }),
  passages: new Grader({ plugins: [...defaultPlugins, whole] }),
  native: new Grader({ segmenter: 'intl' }),
  core: new CoreGrader({ languages: [enUS] }),
  sparse: new Grader({ segmenter: sparse, plugins: [whole] }),
  document: new Grader({
    scoring: { document: ({ issues }) => Math.min(18, 1 + issues.length) },
  }),
};

// A small seeded generator keeps any failure reproducible.
function random(seed: number) {
  return (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * limit);
  };
}
const pieces = [
  'We waited. ',
  'It was quickly reviewed by `foo.bar()`. ',
  'Call `a. B! c`. Then utilize `utilize` again. ',
  'Dr. `x` said the boat came home. ',
  '`really.long.name.that.goes.on.and.on.for.more.than.sixty.four.characters` works. ',
  '“Ready?” `Ada` said quietly. ',
  'e.g. ',
  '\n',
  '\r\n',
  '`one\ntwo`',
  '`space `Then we left. ',
  '`a``b`',
  '🙂',
  '`🌲` ',
  'a',
  '.',
  ' ',
  '',
];
function read(source: string) {
  const opaque: TextRange[] = [];
  let text = '';
  for (const [i, part] of source.split('`').entries()) {
    const start = text.length;
    text += part;
    if (i % 2 && part) opaque.push({ start, end: text.length });
  }
  return { text, opaque };
}
function boundary(text: string, offset: number) {
  return (text.codePointAt(offset - 1) ?? 0) > 0xffff ? offset - 1 : offset;
}

const rounds = 12;
for (const [name, grader] of Object.entries(graders)) {
  test(`random edits match a fresh grade with opaque ranges (${name})`, () => {
    for (let seed = 1; seed <= rounds; seed++) {
      const next = random(seed);
      const some = (count: number) =>
        read(
          Array.from({ length: count }, () => pieces[next(pieces.length)]).join(
            ''
          )
        );
      const session = grader.createSession();
      let { text, opaque } = some(next(2) ? 200 : 20);
      let state = session.update(text, { opaque });
      for (let step = 0; step < 25; step++) {
        assert.deepEqual(
          state.result,
          grader.grade(text, { opaque }),
          `seed ${seed}, step ${step}`
        );
        const from = boundary(text, next(text.length + 1));
        const to = boundary(
          text,
          Math.min(text.length, from + next(next(4) ? 12 : 400))
        );
        const added = some(next(4));
        // Mark or clear existing text without changing it.
        if (!next(3)) {
          added.text = text.slice(from, Math.max(from, to));
          added.opaque =
            next(2) && added.text ? [{ start: 0, end: added.text.length }] : [];
        }
        const end = Math.max(from, to);
        const shift = from + added.text.length - end;
        opaque = [
          ...opaque
            .filter((r) => r.start < from)
            .map((r) => ({ start: r.start, end: Math.min(r.end, from) })),
          ...added.opaque.map((r) => ({
            start: r.start + from,
            end: r.end + from,
          })),
          ...opaque
            .filter((r) => r.end > end)
            .map((r) => ({
              start: Math.max(r.start, end) + shift,
              end: r.end + shift,
            })),
        ];
        text = text.slice(0, from) + added.text + text.slice(end);
        state = next(3)
          ? session.apply({
              from,
              to: end,
              insert: added.text,
              opaque: added.opaque,
            })
          : session.update(text, { opaque });
      }
      session.dispose();
    }
  });
}

test('a long range does not count as lookahead for the splitter', () => {
  // A # within 40 characters after a full stop keeps the sentence going.
  const segmenter = defineSegmenter(
    function* (text) {
      let start = 0;
      for (const { index } of text.matchAll(/\. (?![^#]{0,39}#)|$/g)) {
        const end = Math.min(text.length, index + 1);
        const words = Array.from(
          text.slice(start, end).matchAll(/[a-z]+/gi),
          (match) => ({
            start: start + match.index,
            end: start + match.index + match[0].length,
          })
        );
        if (words.length) yield { start, end, words };
        start = end + 1;
      }
    },
    { words: 0, codeUnits: 40 }
  );
  const grader = new Grader({ segmenter, plugins: [] });
  const code = 'x'.repeat(500);
  const before = 'word '.repeat(90) + 'end. ';
  // Every possible cut near the ranges is only a few visible characters
  // from the text that decides it.
  const text = `${before}${code}. ${code}. ${code}. ${'more '.repeat(200)}`;
  const opaque = [0, 1, 2].map((i) => {
    const start = before.length + i * (code.length + 2);
    return { start, end: start + code.length };
  });
  const session = grader.createSession();
  session.update(text, { opaque });
  const from = opaque[2]!.end + 2;
  const { result } = session.apply({ from, to: from, insert: '#' });
  const edited = text.slice(0, from) + '#' + text.slice(from);
  assert.deepEqual(result, grader.grade(edited, { opaque }));
});

test('text typed inside a range joins it, and text at its edges does not', () => {
  const session = new Grader().createSession();
  const text = 'We call it name here.';
  const words = (from: number, insert: string, to = from) => {
    session.update(text, { opaque: [{ start: 11, end: 15 }] });
    return session.apply({ from, to, insert }).result.counts.words;
  };
  assert.equal(words(13, ' and more '), 5);
  assert.equal(words(15, ' and more'), 7);
  assert.equal(words(11, 'and more '), 7);
  // Replacing the whole range clears it.
  assert.equal(words(11, 'a b', 15), 6);
  // An explicit list describes the new text exactly.
  session.update(text, { opaque: [{ start: 11, end: 15 }] });
  const { result } = session.apply({
    from: 13,
    to: 13,
    insert: ' and more ',
    opaque: [],
  });
  assert.equal(result.counts.words, 8);
});

test('marking a word as code updates findings without changing the text', () => {
  const text = 'We utilize it.\nThey left.';
  const session = new Grader().createSession();
  assert.equal(session.update(text).result.issues.length, 1);
  const opaque = [{ start: 3, end: 10 }];
  assert.deepEqual(session.update(text, { opaque }).result.issues, []);
  assert.equal(session.update(text).result.issues.length, 1);
  assert.deepEqual(
    session.apply({
      from: 3,
      to: 10,
      insert: 'utilize',
      opaque: [{ start: 0, end: 7 }],
    }).result,
    grade(text, { opaque })
  );
});

test('an invalid range leaves the session unchanged', () => {
  const session = new Grader().createSession();
  const { revision } = session.update('We left.');
  const opaque = [{ start: 0, end: 99 }];
  assert.throws(() => session.update('We left.', { opaque }), RangeError);
  assert.throws(
    () => session.apply({ from: 0, to: 0, insert: 'So ', opaque }),
    RangeError
  );
  const { result, revision: after } = session.apply({
    from: 0,
    to: 0,
    insert: '',
  });
  assert.equal(after, revision + 1);
  assert.deepEqual(result, grade('We left.'));
});

test('an edit reuses async results for unchanged opaque text', async () => {
  const seen: string[] = [];
  const review = definePlugin<{ hit: null }>()({
    name: 'review',
    mode: 'async',
    scope: 'sentence',
    async run({ text }) {
      seen.push(text);
      return [];
    },
  });
  const session = new Grader({ plugins: [review] }).createSession();
  session.update('Use it now.\nThey left.', {
    opaque: [{ start: 4, end: 6 }],
  });
  await session.flush();
  session.apply({ from: 0, to: 0, insert: 'So.\n' });
  await session.flush();
  assert.deepEqual(seen.sort(), ['So.', 'They left.', 'Use it now.']);
});
