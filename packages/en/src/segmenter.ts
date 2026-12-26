import { segmentWords, type Word } from './words.js';
import {
  segmentCapital,
  segmentHasPredicate,
  segmentPeriodBreak,
  segmentPrefixes,
  segmentStarters,
} from './period.js';

export { normalizeWord } from './normalization.js';
export type { Word } from './words.js';

/** A trimmed range in the original string, including terminal punctuation. */
export interface Sentence {
  start: number;
  end: number;
  words: Word[];
}

const segmentSpeech =
  /^(?:say|says|said|write|writes|wrote|(?:ask|answer|whisper|shout|exclaim|add|call|yell|mutter|insist|explain|demand|plead|warn|murmur|wonder|repeat|scream|remark|stammer)(?:s|ed)?|(?:repl|cr)(?:y|ies|ied)|(?:continue|inquire|enquire|announce|observe|argue|note|state)(?:s|d)?)$/u;

// A speech tag can contain a title, initials, surname particles or an adverb.
// Look only within the name, never past a new clause or an unrelated action.
function segmentAttribution(
  words: Word[],
  i: number,
  line: string,
  offset: number
): boolean {
  if (words[i].form !== 'i' && segmentStarters.has(words[i].form)) return false;
  for (let j = i + 1; j <= i + 6 && j < words.length; j++) {
    const last = words[j - 1];
    const word = words[j];
    const gap = line.slice(last.end - offset, word.start - offset).trim();
    if (
      gap &&
      !(
        gap === '.' &&
        (last.form.length === 1 || segmentPrefixes.has(last.form))
      )
    )
      return false;
    if (segmentSpeech.test(word.form)) {
      const object = words[j + 1];
      if (!object) return true;
      const after = line.slice(word.end - offset, object.start - offset).trim();
      // The speaker may be introducing the next quote instead.
      if (after) return !/^[,:]\s*["“'‘]/u.test(after);
      if (object.form === 'nothing') return false;
      // A direct object changes the reading of "added" or "called".
      if (
        /^(?:(?:add|call|repeat)(?:s|ed)?|write|writes|wrote)$/u.test(word.form)
      ) {
        return (
          /^(?:to|from|with|in|after|back|out|again|as|and|for|over|through|on)$/u.test(
            object.form
          ) ||
          (word.form.startsWith('call') && object.form === 'aloud') ||
          object.form.endsWith('ly')
        );
      }
      return true;
    }
    if (
      !segmentCapital.test(
        line.slice(word.start - offset, word.end - offset)
      ) &&
      !/^(?:de|del|la|van|von|der|du|da|di)$/u.test(word.form) &&
      !last.form.endsWith("'s") &&
      !word.form.endsWith('ly')
    )
      return false;
  }
  return false;
}

// Capture a run of marks followed by closers and any outer punctuation.
// An em dash can terminate cut-off dialogue just before the closing quote.
const segmentStop =
  /([.!?…‽。！？؟।॥]+(?:\s+[.!?…‽。！？؟।॥]+)*|—(?=["'”’»›]))(["'”’»›」』）】)\]}.!?。！？]*)(?:[⁰¹²³⁴⁵⁶⁷⁸⁹]+(?=\s|$))?/u;

function segmentLine(
  line: string,
  offset: number,
  sentences: Sentence[]
): void {
  const words = segmentWords(line, offset);
  if (!words.length) return;
  let start = offset + line.search(/\S/u);
  let first = 0;
  // A parenthesis or dash between words can open an aside. At the
  // beginning of a sentence it can instead enclose the whole sentence.
  let insideAside = false;
  let insideDash = false;
  for (let i = 1; i < words.length; i++) {
    const previous = words[i - 1];
    const next = words[i];
    if (next.start === previous.end + 1 && line[previous.end - offset] === ' ')
      continue;
    const gap = line.slice(previous.end - offset, next.start - offset);
    const stop = segmentStop.exec(gap);
    if (!stop) {
      if (/[([（【]/u.test(gap)) insideAside = true;
      if (/[)\]）】]/u.test(gap)) insideAside = false;
      if (gap.includes('—')) insideDash = !insideDash;
      continue;
    }

    const marks = stop[1];
    const closers = stop[2];
    const tail = gap.slice(stop.index + stop[0].length);
    const nextText = line.slice(next.start - offset, next.end - offset);
    const capitalized = segmentCapital.test(nextText);
    if (/[,;:]/u.test(tail)) continue;

    // A mark can close an aside or be part of a proper name or title.
    if (insideAside && /[)\]）】]/u.test(closers)) {
      insideAside = false;
      if (/[)\]）】]$/u.test(closers) && !tail.trim()) continue;
    }
    if (insideDash && tail.startsWith('—')) {
      insideDash = false;
      continue;
    }
    if (
      !capitalized &&
      !closers &&
      /^[!?]$/u.test(marks) &&
      /^\p{Ll}/u.test(nextText) &&
      segmentCapital.test(
        line.slice(previous.start - offset, previous.end - offset)
      ) &&
      (i - 1 > first ||
        segmentHasPredicate(next, line, offset) ||
        /^(?:at|in|on|by|with|from)$/u.test(next.form))
    )
      continue;

    if (/["'”’»›]$/u.test(closers) && !tail.trim()) {
      // A period already closes a statement. A trailing attribution would
      // normally use a comma instead, unlike a question or exclamation.
      if (
        !capitalized ||
        (marks !== '.' && segmentAttribution(words, i, line, offset))
      )
        continue;
    } else if (marks === '.' && !closers && stop.index === 0) {
      if (!segmentPeriodBreak(words, i, first, capitalized, line, offset))
        continue;
    } else if (marks !== '.' && /^[.\s…]+$/u.test(marks)) {
      // A repeated word or a hesitation at the start of quoted speech
      // need not end the sentence even before a capital letter.
      if (
        !capitalized ||
        previous.form === next.form ||
        (i - 1 === first && /^["“‘']/u.test(line.charAt(start - offset)))
      )
        continue;
    }

    const end = previous.end + stop.index + stop[0].length;
    sentences.push({ start, end, words: words.slice(first, i) });
    start = next.start - tail.trimStart().length;
    first = i;
    insideAside = false;
    insideDash = false;
  }
  sentences.push({
    start,
    end: offset + line.trimEnd().length,
    words: first ? words.slice(first) : words,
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
