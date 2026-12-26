import {
  ruleTerms,
  ruleModal,
  ruleAdverb,
  ruleDeterminers,
  ruleGet,
  ruleBe,
} from './words.js';
import { defineRule } from './run.js';

const ruleHave = ruleTerms(
  "have has had having haven't hasn't hadn't i've you've we've they've he'd she'd i'd we'd they'd you'd"
);
const ruleAuxiliaries = new Set([
  ...ruleModal,
  ...ruleHave,
  ...ruleBe,
  ...ruleGet,
]);
const ruleObjects = ruleTerms('me him her us them you it');
const ruleIntervening = ruleTerms(
  'not yet ever just now also even again once twice well only first last long here there very quite too all both each'
);
const ruleParticiples = ruleTerms(`
  axed beaten begun bent bet bid bitten blown born borne bought bound bred broken
  brought built burnt burst cast caught chosen cut dealt done drawn driven drunk dug
  eaten fed felt flung flown fought found forbidden forgotten forgiven frozen given grown
  hung heard held hidden hit hurt kept known laid led left lent let lit lost made
  meant met mistaken overcome paid put read rebuilt redone rewritten ridden rung run
  said seen sent set sewn shaken shot shown shut slain sold sought sung sunk spoken
  spent split spun spread stolen struck stuck sued swept taken taught thought thrown tied told torn understood
  upset used owed dyed iced worn won wound woven written withdrawn withheld
`);
const ruleNotParticiples = ruleTerms(`
  bleed crooked greed hundred indeed naked proceed
  reed rugged sacred seed speed succeed tired wicked
`);
const ruleStates = ruleTerms(`
  aged amazed amused annoyed ashamed astonished bearded bored closed committed complicated concerned
  confused crowded delighted depressed disappointed done dressed educated embarrassed engaged
  drunk excited exhausted experienced finished frightened frustrated gifted interested irritated
  limited married mixed pleased prepared qualified related relieved retired satisfied scared
  puzzled shocked skilled startled striped surprised talented terrified thrilled upset worried
`);

// Negative participles and descriptions of appearance or temperament are
// often adjectives. Allow for reversible actions such as unpacking a box.
function ruleState(word: string): boolean {
  return (
    ruleStates.has(word) ||
    /^.{2,}(?:hearted|minded|tempered|haired|skinned|legged)$/u.test(word) ||
    (/^un.+ed$/u.test(word) &&
      !/^un(?:block|box|button|cover|der|fasten|fold|hook|ifi|install|it|latch|load|lock|mask|mute|pack|plug|roll|seal|ti|veil|wrap|zip)/u.test(
        word
      ))
  );
}

// Consume a verb group from left to right. Require be/get after a perfect
// auxiliary so that "has written" stays active and "has been written" does not.
function rulePassiveEnd(forms: string[], i: number): number {
  let j = i;
  const head = forms[i];
  const skipModifiers = () => {
    while (
      j < forms.length &&
      (ruleIntervening.has(forms[j]) || ruleAdverb(forms[j]))
    ) {
      j++;
      // A pair of coordinated adverbs may interrupt a passive verb group.
      if (
        (forms[j] === 'and' || forms[j] === 'but') &&
        ruleAdverb(forms[j - 1]) &&
        ruleAdverb(forms[j + 1] ?? '')
      )
        j++;
    }
  };
  const modal = ruleModal.has(head);
  if (modal) {
    j++;
    skipModifiers();
  }
  const perfect = ruleHave.has(forms[j]) || forms[j]?.endsWith("'ve");
  if (perfect) {
    j++;
    skipModifiers();
    if (forms[j] !== 'been' && forms[j] !== 'gotten') return -1;
  } else if (
    modal &&
    forms[j] !== 'be' &&
    forms[j] !== 'get' &&
    !(head.endsWith("'d") && forms[j] === 'been')
  )
    return -1;
  const short = head.endsWith("'s");
  if (!ruleBe.has(forms[j]) && !ruleGet.has(forms[j]) && !short) return -1;
  j++;
  skipModifiers();
  // A noun's possessive ending is ambiguous unless an auxiliary follows.
  const contracted = short && forms[j] !== 'been' && forms[j] !== 'being';
  if (contracted && !ruleBe.has(head)) return -1;
  if (forms[j] === 'been' && short) {
    j++;
    skipModifiers();
  }
  const progressive = head === 'being' || forms[j] === 'being';
  if (forms[j] === 'being' || forms[j] === 'getting') {
    j++;
    skipModifiers();
  }
  const word = forms[j];
  if (!word || ruleNotParticiples.has(word)) return -1;
  // A following object favors "she has written the report" over "she is written".
  if (
    contracted &&
    (ruleDeterminers.has(forms[j + 1]) || ruleObjects.has(forms[j + 1]))
  )
    return -1;
  if (
    word === 'used' &&
    forms[j + 1] === 'to' &&
    (/^.{2,}ing$/u.test(forms[j + 2]) ||
      ruleDeterminers.has(forms[j + 2]) ||
      ruleObjects.has(forms[j + 2]))
  )
    return -1;
  if (!(ruleParticiples.has(word) || /^(?:\p{L}\p{M}*){3,}ed$/u.test(word)))
    return -1;
  if (
    !progressive &&
    forms[j + 1] !== 'by' &&
    (ruleState(word) ||
      forms[j - 1] === 'very' ||
      (word === 'determined' && forms[j + 1] === 'to'))
  )
    return -1;
  return j;
}

export const passive = defineRule(
  'passive',
  ({ text, words, forms, first }, report) => {
    for (let i = 0; i + 1 < forms.length; i++) {
      const form = forms[i];
      // Contracted auxiliaries can follow a subject outside the word lists.
      if (!ruleAuxiliaries.has(form) && !form.includes("'")) continue;
      const end = rulePassiveEnd(forms, i);
      if (end < 0) continue;
      const word = words[first + end];
      if (/^[\p{Lu}\p{Lt}]\p{M}*\p{Ll}/u.test(text.slice(word.start, word.end)))
        continue;
      // A supplied form can differ in length or spelling from the source.
      // Skip the subject only when the original token has a contraction.
      const head = words[first + i];
      const suffix = /'(?:s|m|d|ve|re|ll)$/u.exec(head.form);
      let start = head.start;
      if (suffix && !ruleModal.has(head.form.slice(0, suffix.index))) {
        const apostrophe = text
          .slice(head.start, head.end)
          .search(/['‘’ʼ＇](?:[\u00ad\u2060]*[a-z]){1,2}[\u00ad\u2060]*$/iu);
        if (apostrophe >= 0) start += apostrophe;
      }
      report(i, end, start);
      i = end;
    }
  }
);
