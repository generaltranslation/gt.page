/** Offsets are half-open UTF-16 indices into the original text. */
export interface Word {
  start: number;
  end: number;
  form: string;
}

export interface Sentence {
  start: number;
  end: number;
  words: Word[];
}

// Match the specialized forms before the ordinary sequence of letters and digits.
// Keep the final period of an initialism available to the sentence splitter.
const segmentInitialism =
  /(?:(?:\p{L}\.)+\p{L}|ph\.d|[bm]\.sc|d\.phil)(?![\p{L}\p{M}\p{Nd}])(?:\.(?=[-']))?/u;
const segmentNumber =
  /(?:\p{Nd}+(?:[,\u2009\u202f]\p{Nd}{3}(?!\p{Nd})|[.:/]\p{Nd}+)+|(?<![\p{L}\p{Nd}.])\.\p{Nd}+)[\p{L}\p{M}\p{Nd}]*/u;
const segmentPlain = /[\p{L}\p{Nd}][\p{L}\p{M}\p{Nd}]*/u;
const segmentStem = `(?:${segmentInitialism.source}|${segmentNumber.source}|${segmentPlain.source})`;

// Limit speculative matches for email users and bare hostnames. Otherwise a
// long dotted list with no domain suffix could be rescanned at every word.
const segmentMailbox =
  /[\p{L}\p{Nd}][\p{L}\p{M}\p{Nd}._%+'-]{0,63}@(?:[\p{L}\p{Nd}-]+\.)+\p{L}{2,}/u;
const segmentDomain =
  /(?:[\p{L}\p{Nd}][\p{L}\p{Nd}-]{0,62}\.){1,5}(?:com|org|net|edu|gov|mil|int|io|co|uk|us|ca|au|ai|dev|app|info|biz|me)\b/u;
const segmentWeb = `(?:(?:https?://|ftp://|www\\.)[^\\s<>"'“”]+|${segmentDomain.source}(?:[/?#][^\\s<>"'“”]*)?)`;
const segmentToken = new RegExp(
  `(${segmentWeb})|${segmentMailbox.source}|${segmentStem}(?:[-']${segmentStem})*`,
  'giu'
);

function segmentWebEnd(value: string): number {
  let end = value.length;
  // A parenthesized URL may itself contain parentheses, as in a wiki link.
  let excess =
    (value.match(/\)/gu)?.length ?? 0) - (value.match(/\(/gu)?.length ?? 0);
  while (end > 0) {
    const last = value.charAt(end - 1);
    if (last === ')' && excess > 0) excess--;
    else if (!/[.,;:!?…»”\]}。！？]/u.test(last)) break;
    end--;
  }
  return end;
}

function segmentWords(line: string, offset: number): Word[] {
  // These substitutions preserve UTF-16 length. Case conversion and NFC may
  // change it, so apply those only after locating each span.
  const source = line
    .replace(/[‘’ʼ＇]/gu, "'")
    .replace(/[‐‑]/gu, '-')
    .replace(/\d\ufe0f?\u20e3/gu, (keycap) => ' '.repeat(keycap.length));
  const words: Word[] = [];
  for (const match of source.matchAll(segmentToken)) {
    const raw = match[0];
    const token = match[1] ? raw.slice(0, segmentWebEnd(raw)) : raw;
    const start = offset + match.index;
    words.push({
      start,
      end: start + token.length,
      form: token.toLowerCase().normalize('NFC'),
    });
  }
  return words;
}

const segmentPrefixes = new Set(
  'mr mrs ms mx dr prof rev hon pres gov sen rep gen lt col capt sgt maj cmdr fr mt messrs mme mlle e.g i.e vs cf'.split(
    ' '
  )
);
const segmentReferences = new Set(
  'no nos fig figs eq eqs vol vols pp ch sec art jan feb mar apr jun jul aug sep sept oct nov dec'.split(
    ' '
  )
);
const segmentAbbreviations = new Set(
  'etc jr sr inc corp co ltd dept univ ave rd blvd apt approx est misc esp min max oz lb lbs ft in hr hrs sec yrs a.m p.m'.split(
    ' '
  )
);
const segmentStarters = new Set(
  'a an the i you he she it we they my his her its our their this that these those there here then now next later today tomorrow yesterday but and so however meanwhile when where who why what how can do is was are'.split(
    ' '
  )
);
const segmentSpeech = new Set(
  'said asked replied answered whispered shouted cried exclaimed added called yelled muttered continued wrote'.split(
    ' '
  )
);
const segmentLocation =
  /^(?:in|at|by|from|to|near|on|onto|off|along|down|past|across|around|through|throughout|outside|inside|towards?)$/u;
const segmentCapital = /^[\p{Lu}\p{Lt}]/u;

function segmentPeriodBreak(
  words: Word[],
  i: number,
  first: number,
  capitalized: boolean,
  line: string,
  offset: number
): boolean {
  const previous = words[i - 1]!.form;
  const next = words[i]!.form;
  const before = i - 2 >= first ? words[i - 2] : undefined;
  const earlier = i - 3 >= first ? words[i - 3]!.form : '';
  // A list marker belongs to the same sentence as the item on its line.
  if (
    i - 1 === first &&
    /^(?:\p{Nd}{1,3}|x{0,3}(?:ix|iv|v?i{0,3}))$/u.test(previous)
  )
    return false;
  if (segmentPrefixes.has(previous)) return false;
  if (previous === 'al' && before?.form === 'et') return capitalized;
  if (previous === 'st') {
    // A street name after a house number or preposition is evidence for
    // "Street". Without it, prefer the title "Saint" before a name.
    if (!capitalized || !before) return false;
    const streetName = line.slice(before.start - offset, before.end - offset);
    return (
      segmentStarters.has(next) ||
      /^\p{Nd}/u.test(streetName) ||
      (segmentCapital.test(streetName) &&
        (segmentLocation.test(earlier) || /^\p{Nd}/u.test(earlier)))
    );
  }
  if (segmentReferences.has(previous) && /^\p{Nd}/u.test(next)) return false;
  if (/^[ap]\.m$/u.test(previous) && /^(?:[acehmp][sd]t|utc|gmt)$/u.test(next))
    return false;
  if (segmentAbbreviations.has(previous) || segmentReferences.has(previous))
    return capitalized;
  if (/^\p{L}$/u.test(previous) || /^\p{L}+(?:\.\p{L}+)+$/u.test(previous)) {
    if (
      !capitalized ||
      (line.charAt(words[i]!.end - offset) === '.' && /^\p{L}$/u.test(next))
    )
      return false;
    if (segmentStarters.has(next.split("'", 1)[0]!)) return true;
    // Prefer to keep a name together. A dotted location followed by a
    // capitalized subject and a likely finite verb suggests a new clause.
    const location = before?.form === 'the' ? earlier : before?.form;
    const predicate = words[i + 1];
    return (
      previous.includes('.') &&
      segmentLocation.test(location ?? '') &&
      !!predicate &&
      /^(?:\p{Ll}{2,}(?:s|ed)|is|was|will|can|would|could|had|did|went|came|left|said)$/u.test(
        line.slice(predicate.start - offset, predicate.end - offset)
      )
    );
  }
  return true;
}

const segmentStop =
  /([.!?…‽。！？؟।॥]+(?:\s+[.!?…‽。！？؟।॥]+)*)(["'”’»›」』）】)\]}]*)/u;

function segmentLine(
  line: string,
  offset: number,
  sentences: Sentence[]
): void {
  const words = segmentWords(line, offset);
  if (!words.length) return;
  let start = offset + line.search(/\S/u);
  let first = 0;
  for (let i = 1; i < words.length; i++) {
    const previous = words[i - 1]!;
    const next = words[i]!;
    const gap = line.slice(previous.end - offset, next.start - offset);
    const stop = segmentStop.exec(gap);
    if (!stop) continue;

    const marks = stop[1]!;
    const tail = gap.slice(stop.index + stop[0].length);
    const capitalized = segmentCapital.test(
      line.slice(next.start - offset, next.end - offset)
    );
    // Quoted speech and its attribution form one sentence.
    if (
      /["'”’»›]/u.test(stop[2]!) &&
      !tail.trim() &&
      (!capitalized ||
        (!segmentStarters.has(next.form) &&
          segmentSpeech.has(words[i + 1]?.form ?? '')))
    )
      continue;
    if (/[,;:]/u.test(tail)) continue;
    if (marks === '.' && stop.index === 0) {
      if (!segmentPeriodBreak(words, i, first, capitalized, line, offset))
        continue;
    } else if (marks !== '.' && /^[.\s…]+$/u.test(marks) && !capitalized)
      continue;

    const end = previous.end + stop.index + stop[0].length;
    sentences.push({ start, end, words: words.slice(first, i) });
    start = next.start - tail.trimStart().length;
    first = i;
  }
  sentences.push({
    start,
    end: offset + line.trimEnd().length,
    words: words.slice(first),
  });
}

/** Segment English prose, treating each line as a fresh sentence boundary. */
export function segment(text: string): Sentence[] {
  const sentences: Sentence[] = [];
  for (const line of text.matchAll(/[^\r\n\v\f\u0085\u2028\u2029]+/gu)) {
    segmentLine(line[0], line.index, sentences);
  }
  return sentences;
}
