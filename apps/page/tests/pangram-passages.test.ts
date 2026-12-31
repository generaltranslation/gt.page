import assert from 'node:assert/strict';
import test from 'node:test';
import { pangramPassages } from '../src/library/pangramPassages.ts';
import type { PangramRange } from '../src/library/pangramProtocol.ts';

const { signal } = new AbortController();
// Forty numbered paragraphs of fifty words each.
const paragraphs = Array.from({ length: 40 }, (_, i) =>
  ('p' + i + ' ').repeat(50).trim()
);
const count = (text: string) => text.split(/\s+/).length;

function setup(respond: (text: string) => PangramRange[]) {
  const sent: string[] = [];
  const passages = pangramPassages(async (text) => {
    sent.push(text);
    return respond(text);
  });
  return { sent, passages };
}

function flag(text: string, from: string, to = from, confidence = 0.9) {
  const start = text.indexOf(from);
  if (start < 0) return [];
  return [{ start, end: text.indexOf(to) + to.length, confidence }];
}

function edit(index: number, change: string) {
  return paragraphs.with(index, change).join('\n');
}

test('an edit sends about 500 words of whole paragraphs and keeps distant flags', async () => {
  const [first, near, last] = [
    paragraphs[2]!,
    paragraphs[19]!,
    paragraphs[38]!,
  ];
  const { sent, passages } = setup((text) => [
    ...flag(text, first),
    ...flag(text, near),
    ...flag(text, last),
  ]);
  const text = paragraphs.join('\n');
  assert.deepEqual(passages.plan(text), { kept: [], pending: [] });
  await passages.scan(text, signal);
  assert.equal(sent[0], text);

  const next = edit(20, 'A new sentence. ' + paragraphs[20]!);
  const { kept, pending } = passages.plan(next);
  const quote = (range: { start: number; end: number }) =>
    next.slice(range.start, range.end);
  assert.deepEqual(kept.map(quote), [first, near, last]);
  assert.match(quote(pending[0]!), /^A new sentence\. p20 .*p20$/);
  const ranges = await passages.scan(next, signal);
  const excerpt = sent[1]!.trim().split('\n');
  assert.ok(count(sent[1]!.trim()) >= 500 && count(sent[1]!.trim()) < 560);
  for (const line of excerpt) assert.ok(next.split('\n').includes(line));
  assert.ok(excerpt.includes(paragraphs[16]!));
  assert.ok(excerpt.includes(paragraphs[24]!));
  // Pangram flagged paragraph 19 again, but it is only context here.
  assert.deepEqual(ranges.map(quote), [first, near, last]);

  // The same text, such as after a formatting change, costs nothing.
  await passages.scan(next, signal);
  assert.equal(sent.length, 2);
});

test('edits at either end and removed paragraphs shift the other flags', async () => {
  const kept = paragraphs[20]!;
  const variants = [
    edit(0, 'Start. ' + paragraphs[0]!),
    edit(39, paragraphs[39]! + ' End.'),
    paragraphs.slice(1).join('\n'),
    paragraphs.slice(0, -1).join('\n'),
    paragraphs.toSpliced(5, 1).join('\n'),
    paragraphs.toSpliced(5, 0, 'An inserted paragraph.').join('\n'),
    'New first line.\n' + paragraphs.join('\n'),
  ];
  for (const next of variants) {
    const { sent, passages } = setup((text) => flag(text, kept));
    await passages.scan(paragraphs.join('\n'), signal);
    const ranges = await passages.scan(next, signal);
    assert.ok(count(sent[1]!.trim()) < 600);
    assert.deepEqual(
      ranges.map(({ start, end }) => next.slice(start, end)),
      [kept]
    );
  }
});

test('an edited passage stays one flag if it is flagged again, with the lower confidence', async () => {
  let flagged = true;
  let confidence = 0.99;
  const { passages } = setup((text) =>
    flagged
      ? [
          {
            start: Math.max(0, text.indexOf('p18')),
            end: text.lastIndexOf('p22') + 3,
            confidence,
          },
        ]
      : []
  );
  await passages.scan(paragraphs.join('\n'), signal);
  const next = edit(20, 'Changed. ' + paragraphs[20]!);
  const expected = {
    start: next.indexOf('p18'),
    end: next.lastIndexOf('p22') + 3,
  };
  // The whole passage loads together, and a failure drops only the edit.
  assert.deepEqual(passages.plan(next), { kept: [], pending: [expected] });
  assert.deepEqual(
    passages.remaining(next).map(({ start, end }) => {
      const text = next.slice(start, end).trim();
      return [text.slice(0, 3), text.slice(-3)];
    }),
    [
      ['p18', 'p19'],
      ['p21', 'p22'],
    ]
  );
  confidence = 0.7;
  assert.deepEqual(await passages.scan(next, signal), [
    { ...expected, confidence: 0.7 },
  ]);
  flagged = false;
  const human = edit(20, 'Rewritten by hand.');
  const split = await passages.scan(human, signal);
  assert.equal(split.length, 2);
  assert.ok(!split.some((r) => human.slice(r.start, r.end).includes('hand')));
});

test('short documents and widely spread edits get a full scan', async () => {
  const short = paragraphs.slice(0, 11);
  const { sent, passages } = setup((text) => flag(text, paragraphs[3]!));
  await passages.scan(short.join('\n'), signal);
  const next = short.with(8, 'Edited. ' + short[8]!).join('\n');
  assert.deepEqual(passages.plan(next).kept, []);
  assert.equal(passages.plan(next).pending.length, 1);
  await passages.scan(next, signal);
  assert.equal(sent[1], next);

  const long = setup(() => []);
  await long.passages.scan(paragraphs.join('\n'), signal);
  const spread = paragraphs.with(1, 'One.').with(38, 'Two.').join('\n');
  await long.passages.scan(spread, signal);
  assert.equal(long.sent[1], spread);
});

test('a failed or canceled check leaves its edits for the next one', async () => {
  let fail = false;
  const { sent, passages } = setup(() => {
    if (fail) throw new Error('offline');
    return [];
  });
  await passages.scan(paragraphs.join('\n'), signal);
  fail = true;
  const first = paragraphs.with(10, 'First edit.');
  await assert.rejects(passages.scan(first.join('\n'), signal));
  fail = false;
  await assert.rejects(
    passages.scan(first.join('\n'), AbortSignal.abort()),
    /abort/i
  );
  await passages.scan(first.with(12, 'Second edit.').join('\n'), signal);
  assert.match(sent.at(-1)!, /First edit\.[\s\S]*Second edit\./);
});
