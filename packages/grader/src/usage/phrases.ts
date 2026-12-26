import {
  usageTerms,
  usageAdverb,
  usageBe,
  usageDeterminers,
  usagePronouns,
} from './words.js';
import type { UsageDetector, UsagePhrase } from './run.js';

const usagePhrases = new Map<string, UsagePhrase[]>();

function addUsagePhrases(
  type: UsagePhrase['type'],
  list: string,
  introductory = false
): void {
  for (const item of list.split('|')) {
    const forms = item.trim().split(/\s+/);
    const bucket = usagePhrases.get(forms[0]) ?? [];
    bucket.push({ type, forms, introductory });
    bucket.sort((a, b) => b.forms.length - a.forms.length);
    usagePhrases.set(forms[0], bucket);
  }
}

// These discourse markers have literal readings inside a clause.
addUsagePhrases(
  'filler',
  'as a matter of fact | at the end of the day | to be honest',
  true
);

addUsagePhrases(
  'filler',
  `
  the fact of the matter is | it goes without saying |
  needless to say | for what it's worth | to tell the truth |
  if you ask me | as you may know | as we all know | generally speaking |
  it is important to note that | it's important to note that | it should be noted that |
  it is worth noting that | it's worth noting that | it is interesting to note that |
  i would like to point out that | i just wanted to say that | i just want to say that |
  when all is said and done | in actual fact |
  basically | essentially | actually | literally
`
);

addUsagePhrases(
  'qualifier',
  `
  to some extent | to a certain extent | to some degree | in some respects |
  in my opinion | in my view | as far as i know | as far as i can tell |
  it seems that | it appears that | it would seem that | it would appear that |
  i suppose | i suspect | i guess | i would argue |
  a little bit | a bit of a | more or less | for the most part |
  perhaps | possibly | probably | maybe | arguably | apparently | presumably |
  seemingly | somewhat | supposedly | potentially | conceivably
`
);

addUsagePhrases(
  'negativeOrIndirect',
  `
  not without | not unlike | not at all uncommon | not at all unusual |
  cannot help but | can't help but | could not help but | couldn't help but |
  do not hesitate to | don't hesitate to | no choice but to | no alternative but to |
  in the absence of | unable to | fails to | failed to | fail to | failing to |
  would it be possible to | would you be able to | i was wondering if |
  i was wondering whether | i wonder if you could | i would appreciate it if |
  it would be helpful if | if you would be so kind as to
`
);

addUsagePhrases(
  'complex',
  `
  a large number of | a great deal of | at the present time | at this point in time |
  at this moment in time | at a later date | at such time as | until such time as |
  by means of | due to the fact that | owing to the fact that | for the reason that |
  despite the fact that | in spite of the fact that | in light of the fact that |
  in the event that | for the purpose of | for the purposes of | with the exception of |
  during the course of | in the course of | in the process of | in the vicinity of |
  in order to | in order for | in accordance with | in connection with | in excess of |
  in relation to | in regard to | with regard to | with regards to | with respect to |
  in lieu of | in close proximity to | in a timely manner | in a position to |
  on a regular basis | on a daily basis | on a weekly basis | prior to | subsequent to |
  has the ability to | have the ability to | had the ability to | is able to | are able to |
  was able to | were able to | make use of | makes use of | made use of | making use of |
  aforementioned | approximately | consequently | currently | furthermore | henceforth |
  heretofore | nevertheless | notwithstanding | numerous | previously | subsequently |
  sufficient | sufficiently | thereafter | utilization | commencement | termination
`
);

for (const verb of usageTerms(`
  ascertain commence demonstrate discontinue endeavor facilitate implement indicate
  initiate obtain participate procure purchase retain terminate utilize
`)) {
  const stem = verb.endsWith('e') ? verb.slice(0, -1) : verb;
  addUsagePhrases('complex', `${verb}|${verb}s|${stem}ed|${stem}ing`);
}

export const usageGradable = usageTerms(`
  bad beautiful big busy certain clear close cold common concerned confident dark
  difficult different disappointed easy excited expensive far fast few fine glad good
  great happy hard hot important interesting large late likely little long loud many
  much near nice obvious often old pleased poor proud quiet rare sad simple slow
  small soon strong sure surprised tired useful warm well wrong young
  best worst tall short true rich safe bright clever early
`);
const usageIndirect = usageTerms(`
  impossible improbable inaccessible inaccurate inadequate inappropriate incorrect
  insignificant infrequent invalid invisible irrelevant uncommon unclear unexpected
  unheard unlikely unnecessary unreasonable unrelated unusual unimportant unknown
  untrue wrong dissimilar ineffective inconsistent
`);
const usageHedges = usageTerms('kind sort');
const usageThoughtObjects = usageTerms(
  'of about through over on in so otherwise deeply carefully'
);

// Resolve the longest phrases once. A disabled filler check must not turn
// "generally speaking" into an adverb finding, for example.
function findPhrases(forms: string[]) {
  const matches: (UsagePhrase | undefined)[] = [];
  for (let i = 0; i < forms.length; i++) {
    const phrase = usagePhrases
      .get(forms[i])
      ?.find(
        ({ forms: pattern, introductory }) =>
          (!introductory || i === 0) &&
          pattern.every((part, offset) => forms[i + offset] === part)
      );
    if (phrase) {
      matches[i] = phrase;
      i += phrase.forms.length - 1;
    }
  }
  return matches;
}

export function phraseDetector(
  type: UsagePhrase['type'] | 'intensifier' | 'adverb',
  match?: (forms: string[], i: number) => number
): UsageDetector {
  return (run, report) => {
    const { forms } = run;
    const phrases = (run.phrases ??= findPhrases(forms));
    for (let i = 0; i < forms.length; i++) {
      const phrase = phrases[i];
      if (phrase) {
        const end = i + phrase.forms.length - 1;
        if (phrase.type === type) report(i, end);
        i = end;
      } else if (match) {
        const end = match(forms, i);
        if (end >= 0) report(i, end);
      }
    }
  };
}

export const complex = phraseDetector('complex');

export const filler = phraseDetector('filler', (forms, i) => {
  const next = forms[i + 1];
  return forms[i] === 'just' &&
    (next === 'want' || next === 'wanted' || next === 'think')
    ? i
    : -1;
});

export const qualifier = phraseDetector('qualifier', (forms, i) => {
  const form = forms[i],
    next = forms[i + 1],
    prev = forms[i - 1];
  if (
    form === 'i' &&
    (next === 'think' || next === 'believe') &&
    !usageThoughtObjects.has(forms[i + 2])
  )
    return i + 1;
  if (
    usageHedges.has(form) &&
    next === 'of' &&
    !usageDeterminers.has(prev) &&
    (usageGradable.has(forms[i + 2]) ||
      usageAdverb(forms[i + 2] ?? '') ||
      (forms[i + 2] && (usageBe.has(prev) || usagePronouns.has(prev))))
  )
    return i + 1;
  return -1;
});

export const negativeOrIndirect = phraseDetector(
  'negativeOrIndirect',
  (forms, i) => {
    if (forms[i] !== 'not' && !forms[i].endsWith("n't")) return -1;
    let j = i + 1;
    if (forms[j] === 'be') j++;
    if (usageIndirect.has(forms[j])) return j;
    return forms[j] === 'able' && forms[j + 1] === 'to' ? j + 1 : -1;
  }
);
