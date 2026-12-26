import { isGradable } from './phrases.js';
import { ruleAdverb, ruleDeterminers, ruleTerms } from './words.js';

export const ruleIntensifiers = ruleTerms(`
  absolutely awfully completely decidedly deeply downright enormously especially
  exceptionally excessively extraordinarily extremely highly immensely incredibly
  intensely overly particularly perfectly positively profoundly purely quite really
  remarkably ridiculously seriously terribly thoroughly totally tremendously
  truly unbelievably utterly very wildly
`);
export const ruleSoftDegree = ruleTerms('pretty rather fairly so');
// In “this very room”, very identifies a noun. A gradable adjective or
// adverb after the determiner still admits degree (“this very small room”).
function ruleIdentity(before: string, after: string): boolean {
  return (
    ruleDeterminers.has(before) &&
    before !== 'a' &&
    before !== 'an' &&
    !isGradable(after) &&
    !ruleAdverb(after) &&
    !/(?:able|ible|ive|ous|less|ful|ish|ent|ant|ed|ing)$/.test(after)
  );
}

export function isDegree(forms: string[], i: number): boolean {
  const form = forms[i],
    next = forms[i + 1];
  return (
    (ruleSoftDegree.has(form) &&
      (isGradable(next) || ruleAdverb(next ?? ''))) ||
    (ruleIntensifiers.has(form) &&
      !!next &&
      !(form === 'very' && ruleIdentity(forms[i - 1], next)))
  );
}
