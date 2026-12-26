import { isDegree, ruleIntensifiers, ruleSoftDegree } from './degree.js';
import { phraseDetector } from './phrases.js';
import {
  ruleTerms,
  ruleDeterminers,
  ruleAdverb,
  ruleModal,
  ruleBe,
  ruleGet,
  ruleAdjuncts,
  ruleTimes,
  rulePronouns,
  rulePositionAdverbs,
} from './words.js';

const ruleLinking = ruleTerms(
  'seem seems seemed look looks looked become becomes became remain remains remained feel feels felt sound sounds sounded stay stays stayed turn turns turned'
);

// These forms can precede nouns or follow linking verbs as adjectives.
// After an action they can end a clause or precede another adjunct.
function rulePostAdverb(forms: string[], i: number): boolean {
  const next = forms[i + 1];
  if (
    next &&
    !ruleAdjuncts.has(next) &&
    !ruleTimes.has(next) &&
    next !== 'enough'
  )
    return false;
  let j = i - 1;
  while (
    j >= 0 &&
    (ruleAdverb(forms[j]) ||
      ruleIntensifiers.has(forms[j]) ||
      ruleSoftDegree.has(forms[j]) ||
      /^(?:not|too)$/u.test(forms[j]))
  )
    j--;
  if (forms[j - 1] === 'a' && /^(?:bit|little)$/u.test(forms[j])) j -= 2;
  const prev = forms[j];
  return (
    !!prev &&
    prev !== 'to' &&
    !ruleModal.has(prev) &&
    !(forms[i] === 'fast' && rulePronouns.has(prev)) &&
    !ruleDeterminers.has(prev) &&
    !ruleBe.has(prev) &&
    !ruleLinking.has(prev) &&
    !ruleGet.has(prev)
  );
}

export const adverb = phraseDetector('adverb', (forms, i) => {
  const form = forms[i];
  if (form === 'never' || form === 'not') return -1;
  const matches =
    (rulePositionAdverbs.has(form) && rulePostAdverb(forms, i)) ||
    ruleAdverb(form);
  return matches && !isDegree(forms, i) ? i : -1;
});
