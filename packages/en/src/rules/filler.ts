import { phraseDetector } from './phrases.js';

export const filler = phraseDetector('filler', (forms, i) => {
  const next = forms[i + 1];
  return forms[i] === 'just' &&
    (next === 'want' || next === 'wanted' || next === 'think')
    ? i
    : -1;
});
