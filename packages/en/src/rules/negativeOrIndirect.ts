import { phraseDetector } from './phrases.js';
import { ruleTerms } from './words.js';

const ruleIndirect = ruleTerms(`
  impossible improbable inaccessible inaccurate inadequate inappropriate incorrect
  insignificant infrequent invalid invisible irrelevant uncommon unclear unexpected
  unheard unlikely unnecessary unreasonable unrelated unusual unimportant unknown
  untrue wrong dissimilar ineffective inconsistent
`);

export const negativeOrIndirect = phraseDetector(
  'negativeOrIndirect',
  (forms, i) => {
    if (forms[i] !== 'not' && !forms[i].endsWith("n't")) return -1;
    let j = i + 1;
    if (forms[j] === 'be') j++;
    if (ruleIndirect.has(forms[j])) return j;
    return forms[j] === 'able' && forms[j + 1] === 'to' ? j + 1 : -1;
  }
);
