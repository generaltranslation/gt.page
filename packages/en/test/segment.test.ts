import assert from 'node:assert/strict';
import test from 'node:test';
import { segment, type Sentence, type Word } from '@gt-grader/en';

function sentences(...expected: string[]) {
  const text = expected.join(' ');
  const actual: Sentence[] = segment(text);
  assert.deepEqual(
    actual.map(({ start, end }) => text.slice(start, end)),
    expected
  );
}

function tokens(text: string) {
  const words: Word[] = segment(text).flatMap((s) => s.words);
  return words.map(({ start, end }) => text.slice(start, end));
}

test('speech tags stay with dialogue while independent actions start a sentence', () => {
  for (const speaker of ['Mary', 'I', 'Dr. Ana M. Scott', 'Ana de la Cruz']) {
    sentences(`“Who’s there?” ${speaker} asked.`, 'Nobody answered.');
    sentences('“Who’s there?”', `${speaker} knocked on the door.`);
  }
  sentences('“Who’s there?” Mary asks.', '“Where did you go?” Ruth inquired.');
  sentences('“It’s over.”', 'I called a cab.');
  sentences('“It’s over!”', 'I called a cab.');
  sentences('“It’s over!” I called out.');
  sentences('I asked, “Are you sure?”', 'Maya replied, “Absolutely.”');
});

test('hesitation and interrupted speech', () => {
  sentences('“I… I don’t know,” she said.');
  sentences('“I was only trying to—”', 'She stopped herself.');
  sentences('“Well . . . Maya might know,” I said.', 'She nodded.');
  sentences('Wait...', 'Did you hear that?');
});

test('inner punctuation and punctuation after a closing bracket', () => {
  sentences(
    'The cabin was warm (too warm!) for us.',
    'My uncle (remember him?) is coming to dinner.'
  );
  sentences('It fit (just!).', 'Is it big enough (12 ft.)?', 'Yes.');
  sentences('We paused.', '(What a day!)', 'Then we left.');
  sentences('The drummer—was it Kai?—missed a beat.');
});

test('capital letters can be part of an expression or start a new sentence', () => {
  sentences(
    'The tour begins at 9 a.m. New York time.',
    'MEET AT 5 P.M. IN THE LOBBY.'
  );
  sentences('At 8 p.m. Tessa arrived.', 'We left at 9 p.m.', 'Sam stayed.');
  sentences('I got an A.', 'Mom was thrilled.');
  sentences('We toured the U.S.', 'Canada was next.', 'The U.S. Navy arrived.');
  sentences(
    'We saw Oklahoma! last night.',
    'I saw Panic! at the Disco in Denver.'
  );
});

test('compound joiners and number glyphs preserve the complete source word', () => {
  assert.deepEqual(tokens('She carved a jack-o’-lantern.'), [
    'She',
    'carved',
    'a',
    'jack-o’-lantern',
  ]);
  assert.deepEqual(tokens('Add ½ cup of milk.'), [
    'Add',
    '½',
    'cup',
    'of',
    'milk',
  ]);
  assert.deepEqual(tokens('I saw P!nk in concert.'), [
    'I',
    'saw',
    'P!nk',
    'in',
    'concert',
  ]);
  assert.deepEqual(tokens('Ⅳ ⅜ ¹⁄₈ 1/8 2½-mile 3⁄4-inch rock-’n’-roll'), [
    'Ⅳ',
    '⅜',
    '¹⁄₈',
    '1/8',
    '2½-mile',
    '3⁄4-inch',
    'rock-’n’-roll',
  ]);
});

test('matching forms do not change offsets across layout hints, accents and emoji', () => {
  const text =
    '🪪\r\n   Jose\u0301’s docu\u00adment and T-\u2060shirt.\u2028  P!nk.';
  const [a, b] = segment(text);
  assert.deepEqual(
    a.words.map((w) => w.form),
    ["josé's", 'document', 'and', 't-shirt']
  );
  assert.equal(
    text.slice(a.start, a.end),
    'Jose\u0301’s docu\u00adment and T-\u2060shirt.'
  );
  assert.equal(text.slice(b.words[0].start, b.words[0].end), 'P!nk');
  assert.equal(b.words[0].form, 'p!nk');
});

test('names and initials differ from labels and place abbreviations', () => {
  sentences('Wes and J. Reed walked home together.');
  sentences('We compared plans A and B.', 'Reed liked both.');
  sentences('We visited the U.S. Senate offices in March.');
  sentences('I left Washington, D.C.', 'John stayed there.');
  sentences('I sent Mary St. James flowers.');
  sentences('I crossed Mary St.', 'James bought flowers.');
  sentences('A gym opened at Jack Reed Jr. School in Denver.');
  sentences('I thanked Jack Reed Jr.', 'School started early that day.');
  sentences('Do you need a DVD?', 'eBay sells used copies.');
  sentences('The show ended at 9 p.m.', 'This time we stayed.');
});

test('an embedded aside can end before a proper name', () => {
  sentences('At noon (finally!) Marie arrived.', 'She left.');
  sentences('On Tuesday—can you believe it?—Sam won again.');
  sentences('They left.', '(Was it noon?)', 'Marie stayed.');
  sentences('Oklahoma! opened last night.', 'We saw it.');
});

test('a speaker can be a relative and a speech verb can describe another action', () => {
  sentences('“Who’s there?” Jo’s mother asks.');
  sentences('“Who’s there?”', 'Jo’s mother opens the door.');
  sentences('I shouted, “Stop!”', 'Rita repeated the experiment anyway.');
  sentences('“Stop!” Rita repeated.', 'I put the beaker down.');
});

test('numeric spans and normalized forms are independent of later links', () => {
  for (const token of [
    '４E+３',
    '2e+7',
    '7.3E−5',
    '10⁻³',
    '3⁄4',
    '¹⁄₈',
    'v2.1.3',
    'M!RA',
    'T-\u2060shirt',
  ]) {
    const text = 'Check ' + token + ' here.';
    const [plain] = segment(text);
    assert.deepEqual(plain, segment(text + ' See https://example.org.')[0]);
    assert.deepEqual(tokens(text), ['Check', token, 'here']);
  }
  sentences('We won.¹', 'The crowd cheered.');
  assert.deepEqual(tokens('We won.¹ The crowd cheered.'), [
    'We',
    'won',
    'The',
    'crowd',
    'cheered',
  ]);
});

test('URL and email punctuation stays inside the right range', () => {
  for (const token of [
    'orders!rush@example.org',
    'sales&support@example.org',
    "https://example.org/wiki/O'Brien",
    'example.org:8443/status',
    'https://example.org/2022–2023/results',
    'https://example.org/wiki/Sea_(film)',
  ]) {
    assert.deepEqual(tokens('See (' + token + ')—then go.'), [
      'See',
      token,
      'then',
      'go',
    ]);
    assert.deepEqual(tokens('Visit <' + token + '>.'), ['Visit', token]);
  }
});
