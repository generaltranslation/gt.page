import { isGradable, phraseDetector } from './phrases.js';
import {
  ruleTerms,
  ruleAdverb,
  ruleBe,
  ruleDeterminers,
  rulePronouns,
} from './words.js';

const ruleHedges = ruleTerms('kind sort');
const ruleThoughtObjects = ruleTerms(
  'of about through over on in so otherwise deeply carefully'
);

export const qualifier = phraseDetector('qualifier', (forms, i) => {
  const form = forms[i],
    next = forms[i + 1],
    prev = forms[i - 1];
  if (
    form === 'i' &&
    (next === 'think' || next === 'believe') &&
    !ruleThoughtObjects.has(forms[i + 2])
  )
    return i + 1;
  if (
    ruleHedges.has(form) &&
    next === 'of' &&
    !ruleDeterminers.has(prev) &&
    (isGradable(forms[i + 2]) ||
      ruleAdverb(forms[i + 2] ?? '') ||
      (forms[i + 2] && (ruleBe.has(prev) || rulePronouns.has(prev))))
  )
    return i + 1;
  return -1;
});
