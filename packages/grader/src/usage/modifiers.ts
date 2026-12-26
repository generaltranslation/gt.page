import {
  usageTerms,
  usageDeterminers,
  usageAdverb,
  usageModal,
  usageBe,
  usageGet,
  usageAdjuncts,
  usageTimes,
  usagePronouns,
  usagePositionAdverbs,
} from './words.js';
import { usageGradable, phraseDetector } from './phrases.js';

const usageIntensifiers = usageTerms(`
  absolutely awfully completely decidedly deeply downright enormously especially
  exceptionally excessively extraordinarily extremely highly immensely incredibly
  intensely overly particularly perfectly positively profoundly purely quite really
  remarkably ridiculously seriously terribly thoroughly totally tremendously
  truly unbelievably utterly very wildly
`);
const usageSoftDegree = usageTerms('pretty rather fairly so');
// In “this very room”, very identifies a noun. A gradable adjective or
// adverb after the determiner still admits degree (“this very small room”).
function usageIdentity(before: string, after: string): boolean {
  return (
    usageDeterminers.has(before) &&
    before !== 'a' &&
    before !== 'an' &&
    !usageGradable.has(after) &&
    !usageAdverb(after) &&
    !/(?:able|ible|ive|ous|less|ful|ish|ent|ant|ed|ing)$/.test(after)
  );
}
const usageLinking = usageTerms(
  'seem seems seemed look looks looked become becomes became remain remains remained feel feels felt sound sounds sounded stay stays stayed turn turns turned'
);

// These forms can precede nouns or follow linking verbs as adjectives.
// After an action they can end a clause or precede another adjunct.
function usagePostAdverb(forms: string[], i: number): boolean {
  const next = forms[i + 1];
  if (
    next &&
    !usageAdjuncts.has(next) &&
    !usageTimes.has(next) &&
    next !== 'enough'
  )
    return false;
  let j = i - 1;
  while (
    j >= 0 &&
    (usageAdverb(forms[j]) ||
      usageIntensifiers.has(forms[j]) ||
      usageSoftDegree.has(forms[j]) ||
      /^(?:not|too)$/u.test(forms[j]))
  )
    j--;
  if (forms[j - 1] === 'a' && /^(?:bit|little)$/u.test(forms[j])) j -= 2;
  const prev = forms[j];
  return (
    !!prev &&
    prev !== 'to' &&
    !usageModal.has(prev) &&
    !(forms[i] === 'fast' && usagePronouns.has(prev)) &&
    !usageDeterminers.has(prev) &&
    !usageBe.has(prev) &&
    !usageLinking.has(prev) &&
    !usageGet.has(prev)
  );
}

function isDegree(forms: string[], i: number): boolean {
  const form = forms[i],
    next = forms[i + 1];
  return (
    (usageSoftDegree.has(form) &&
      (usageGradable.has(next) || usageAdverb(next ?? ''))) ||
    (usageIntensifiers.has(form) &&
      !!next &&
      !(form === 'very' && usageIdentity(forms[i - 1], next)))
  );
}

export const intensifier = phraseDetector('intensifier', (forms, i) =>
  isDegree(forms, i) ? i : -1
);

export const adverb = phraseDetector('adverb', (forms, i) => {
  const form = forms[i];
  const matches =
    (usagePositionAdverbs.has(form) && usagePostAdverb(forms, i)) ||
    usageAdverb(form);
  return matches && !isDegree(forms, i) ? i : -1;
});
