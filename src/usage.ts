import type { Sentence, Word } from './segment.js';
import type { Issue } from './types.js';

function usageTerms(list: string): Set<string> {
  return new Set(list.trim().split(/\s+/));
}

type UsagePhrase = {
  type: Issue['type'];
  forms: string[];
  introductory: boolean;
};
const usagePhrases = new Map<string, UsagePhrase[]>();

function addUsagePhrases(
  type: Issue['type'],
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

const usageIntensifiers = usageTerms(`
  absolutely awfully completely decidedly deeply downright enormously especially
  exceptionally excessively extraordinarily extremely highly immensely incredibly
  intensely overly particularly perfectly positively profoundly purely quite really
  remarkably ridiculously seriously terribly thoroughly totally tremendously
  truly unbelievably utterly very wildly
`);
const usageGradable = usageTerms(`
  bad beautiful big busy certain clear close cold common concerned confident dark
  difficult different disappointed easy excited expensive far fast few fine glad good
  great happy hard hot important interesting large late likely little long loud many
  much near nice obvious often old pleased poor proud quiet rare sad simple slow
  small soon strong sure surprised tired useful warm well wrong young
  best worst tall short true rich safe bright clever early
`);

// These need a verb in context. Exclude them from the suffix rule even
// when they also describe a schedule, as in “a weekly meeting”.
const usagePositionAdverbs = usageTerms(
  'hourly daily weekly monthly quarterly yearly early fast hard kindly'
);

// The suffix rule only sees words of five or more letters. Group exceptions
// by use so that related forms can be reviewed together.
const usageNotAdverbs = usageTerms(`
  assembly belly family folly jelly melancholy
  butterfly dragonfly firefly housefly mayfly
  apply reapply comply imply multiply reply supply resupply bully rally tally

  brotherly sisterly fatherly motherly neighborly friendly unfriendly elderly
  cowardly godly kingly manly scholarly
  burly chilly curly gangly hilly portly prickly sickly smelly sparkly woolly
  comely ghastly ghostly jolly lively lonely lovely silly sprightly surly unruly
  costly deadly earthly goodly heavenly homely leisurely lowly stately worldly
  likely unlikely orderly disorderly timely untimely unholy unsightly
  easterly northerly southerly westerly

  beverly bradly emily italy kimberly
  billy dolly holly kelly milly molly nelly polly sally shelly willy
`);
for (const word of usagePositionAdverbs) usageNotAdverbs.add(word);

const usageOtherAdverbs = usageTerms(
  'always almost already never often seldom sometimes soon still usually'
);

function usageAdverb(form: string): boolean {
  return (
    usageOtherAdverbs.has(form) ||
    (form.length >= 5 &&
      /^[\p{L}\p{M}]+ly$/u.test(form) &&
      !usageNotAdverbs.has(form))
  );
}

function usagePairs(
  table: Map<string, Set<string>>,
  verbs: string,
  objects: string
): void {
  const choices = usageTerms(objects);
  for (const verb of usageTerms(verbs)) table.set(verb, choices);
}

const usageWeakPairs = new Map<string, Set<string>>();
usagePairs(
  usageWeakPairs,
  'run runs running ran',
  'quickly rapidly swiftly fast slowly hurriedly'
);
usagePairs(
  usageWeakPairs,
  'walk walks walked walking',
  'quickly slowly quietly softly briskly heavily aimlessly cautiously'
);
usagePairs(
  usageWeakPairs,
  'move moves moved moving go goes went gone going',
  'quickly slowly rapidly suddenly quietly silently carefully swiftly'
);
usagePairs(
  usageWeakPairs,
  'say says saying said speak speaks spoke spoken speaking talk talks talked talking',
  'quietly softly loudly angrily sharply quickly slowly gently harshly nervously'
);
usagePairs(
  usageWeakPairs,
  'look looks looked looking',
  'closely carefully briefly quickly intently angrily'
);
usagePairs(
  usageWeakPairs,
  'eat eats ate eaten eating drink drinks drank drunk drinking',
  'quickly rapidly hungrily greedily slowly'
);
usagePairs(
  usageWeakPairs,
  'hold holds held holding grab grabs grabbed grabbing',
  'firmly tightly'
);
usagePairs(
  usageWeakPairs,
  'laugh laughs laughed laughing cry cries cried crying',
  'loudly softly quietly uncontrollably'
);
usagePairs(
  usageWeakPairs,
  'hit hits hitting push pushes pushed pushing pull pulls pulled pulling',
  'hard forcefully gently violently'
);

const usageActions = new Map<string, Set<string>>();
usagePairs(
  usageActions,
  'make makes made making',
  `
  adjustment adjustments announcement announcements apology appearance attempt attempts
  assessment change changes choice choices comparison comparisons contribution contributions
  decision decisions determination discovery discoveries improvement improvements
  inquiry inquiries investigation judgment observation observations payment payments
  plan plans prediction predictions proposal proposals recommendation recommendations reduction
  reference request requests selection statement statements suggestion suggestions
`
);
usagePairs(
  usageActions,
  'conduct conducts conducted conducting carry-out',
  `
  analysis analyses assessment assessments audit audits evaluation evaluations
  examination examinations experiment experiments inspection inspections
  investigation investigations review reviews search searches study studies survey surveys
`
);
usagePairs(
  usageActions,
  'do does did done doing perform performs performed performing',
  `
  analysis analyses assessment assessments audit audits calculation calculations
  evaluation evaluations examination examinations inspection inspections
  investigation investigations review reviews search searches study studies test tests
`
);
usagePairs(
  usageActions,
  'give gives gave given giving',
  'approval consideration description explanation indication permission response'
);
usagePairs(
  usageActions,
  'provide provides provided providing',
  'assistance confirmation description explanation guidance notification support'
);
usagePairs(
  usageActions,
  'take takes taken took taking',
  'action actions look measurement measurements note steps'
);
usagePairs(
  usageActions,
  'reach reaches reached reaching',
  'agreement conclusion conclusions decision decisions'
);
usagePairs(
  usageActions,
  'offer offers offered offering',
  'assistance explanation suggestion suggestions'
);
usagePairs(usageActions, 'issue issues issued issuing', 'warning warnings');
usagePairs(
  usageActions,
  'have has had having',
  'conversation conversations debate discussion discussions impact influence look meeting meetings'
);
const usageDeterminers = usageTerms(
  'a an the this that these those my our your his her its their some any no'
);
const usageActionModifiers = usageTerms(
  'better brief careful close closer complete detailed difficult final formal full further immediate important informed initial necessary new quick thorough'
);
const usageAdjuncts = usageTerms(
  'about above across after against along among around as at before behind below between beyond by during for from in into near of off on onto out over past since through throughout to toward under until upon with within without and but or nor so yet if when while because that which who where how whether'
);
const usageTimes = usageTerms(
  'now today tonight yesterday tomorrow later then last next every each again here there monday tuesday wednesday thursday friday saturday sunday'
);

function usageActionEnd(forms: string[], i: number): number {
  let j = i + 1;
  let verb = forms[i];
  if (/^(?:carry|carries|carried|carrying)$/.test(verb) && forms[j] === 'out') {
    verb = 'carry-out';
    j++;
  }
  const nouns = usageActions.get(verb);
  if (!nouns) return -1;
  if (usageDeterminers.has(forms[j])) j++;
  if (usageActionModifiers.has(forms[j])) j++;
  if (!nouns.has(forms[j])) return -1;
  // A further content word may be the object of the verb. In “make a
  // payment schedule”, payment modifies schedule rather than naming an act.
  const after = forms[j + 1];
  return !after ||
    usageAdjuncts.has(after) ||
    usageTimes.has(after) ||
    usageDeterminers.has(after) ||
    usagePronouns.has(after) ||
    usageAdverb(after) ||
    /(?:ed|ing)$/u.test(after)
    ? j
    : -1;
}

const usageBe = usageTerms(
  "am are is was were be been being isn't aren't wasn't weren't i'm he's she's it's that's who's what's we're you're they're"
);
const usageHave = usageTerms(
  "have has had having haven't hasn't hadn't i've you've we've they've he'd she'd i'd we'd they'd you'd"
);
const usageModal = usageTerms(`
  can could will would shall should may might must cannot can't couldn't won't wouldn't shouldn't
  mustn't shan't needn't mightn't i'll you'll he'll she'll it'll they'll we'll i'd you'd he'd she'd we'd they'd
`);
const usageGet = usageTerms('get gets got gotten getting');
const usageObjects = usageTerms('me him her us them you it');
const usageIntervening = usageTerms(
  'not yet ever just now also even again once twice well only first last long here there very quite too all both each'
);
const usageParticiples = usageTerms(`
  axed beaten begun bent bet bid bitten blown born borne bought bound bred broken
  brought built burnt burst cast caught chosen cut dealt done drawn driven drunk dug
  eaten fed felt flung flown fought found forbidden forgotten forgiven frozen given grown
  hung heard held hidden hit hurt kept known laid led left lent let lit lost made
  meant met mistaken overcome paid put read rebuilt redone rewritten ridden rung run
  said seen sent set sewn shaken shot shown shut slain sold sought sung sunk spoken
  spent split spun spread stolen struck stuck sued swept taken taught thought thrown tied told torn understood
  upset used owed dyed iced worn won wound woven written withdrawn withheld
`);
const usageNotParticiples = usageTerms(`
  bleed crooked greed hundred indeed naked proceed
  reed rugged sacred seed speed succeed tired wicked
`);
const usageStates = usageTerms(`
  aged amazed amused annoyed ashamed astonished bearded bored closed committed complicated concerned
  confused crowded delighted depressed disappointed done dressed educated embarrassed engaged
  drunk excited exhausted experienced finished frightened frustrated gifted interested irritated
  limited married mixed pleased prepared qualified related relieved retired satisfied scared
  puzzled shocked skilled startled striped surprised talented terrified thrilled upset worried
`);

// Negative participles and descriptions of appearance or temperament are
// often adjectives. Allow for reversible actions such as unpacking a box.
function usageState(word: string): boolean {
  return (
    usageStates.has(word) ||
    /^.{2,}(?:hearted|minded|tempered|haired|skinned|legged)$/u.test(word) ||
    (/^un.+ed$/u.test(word) &&
      !/^un(?:block|box|button|cover|der|fasten|fold|hook|ifi|install|it|latch|load|lock|mask|mute|pack|plug|roll|seal|ti|veil|wrap|zip)/u.test(
        word
      ))
  );
}

// Consume a verb group from left to right. Require be/get after a perfect
// auxiliary so that "has written" stays active and "has been written" does not.
function usagePassiveEnd(forms: string[], i: number): number {
  let j = i;
  const head = forms[i];
  const skipModifiers = () => {
    while (
      j < forms.length &&
      (usageIntervening.has(forms[j]) || usageAdverb(forms[j]))
    ) {
      j++;
      // A pair of coordinated adverbs may interrupt a passive verb group.
      if (
        (forms[j] === 'and' || forms[j] === 'but') &&
        usageAdverb(forms[j - 1]) &&
        usageAdverb(forms[j + 1] ?? '')
      )
        j++;
    }
  };
  const modal = usageModal.has(head);
  if (modal) {
    j++;
    skipModifiers();
  }
  const perfect = usageHave.has(forms[j]) || forms[j]?.endsWith("'ve");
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
  if (!usageBe.has(forms[j]) && !usageGet.has(forms[j]) && !short) return -1;
  j++;
  skipModifiers();
  // A noun's possessive ending is ambiguous unless an auxiliary follows.
  const contracted = short && forms[j] !== 'been' && forms[j] !== 'being';
  if (contracted && !usageBe.has(head)) return -1;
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
  if (!word || usageNotParticiples.has(word)) return -1;
  // A following object favors "she has written the report" over "she is written".
  if (
    contracted &&
    (usageDeterminers.has(forms[j + 1]) || usageObjects.has(forms[j + 1]))
  )
    return -1;
  if (
    word === 'used' &&
    forms[j + 1] === 'to' &&
    (/^.{2,}ing$/u.test(forms[j + 2]) ||
      usageDeterminers.has(forms[j + 2]) ||
      usageObjects.has(forms[j + 2]))
  )
    return -1;
  if (!(usageParticiples.has(word) || /^(?:\p{L}\p{M}*){3,}ed$/u.test(word)))
    return -1;
  if (
    !progressive &&
    forms[j + 1] !== 'by' &&
    (usageState(word) ||
      forms[j - 1] === 'very' ||
      (word === 'determined' && forms[j + 1] === 'to'))
  )
    return -1;
  return j;
}

const usageIndirect = usageTerms(`
  impossible improbable inaccessible inaccurate inadequate inappropriate incorrect
  insignificant infrequent invalid invisible irrelevant uncommon unclear unexpected
  unheard unlikely unnecessary unreasonable unrelated unusual unimportant unknown
  untrue wrong dissimilar ineffective inconsistent
`);
const usageHedges = usageTerms('kind sort');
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
const usagePronouns = usageTerms('i we you he she it they');
const usageThoughtObjects = usageTerms(
  'of about through over on in so otherwise deeply carefully'
);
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

// Work within uninterrupted runs. Quotes and punctuation can bound a
// phrase but cannot join two unrelated words into one suggestion.
function usageRun(
  text: string,
  words: Word[],
  first: number,
  forms: string[],
  issues: Issue[]
): void {
  const emit = (type: Issue['type'], start: number, end = start) => {
    const word = words[first + start];
    // Separate a contracted subject from its auxiliary, using the original
    // token end because NFC can change the width of the subject.
    const suffix =
      type === 'passive' && /'(?:s|m|d|ve|re|ll)$/u.exec(word.form);
    issues.push({
      type,
      start:
        suffix && !usageModal.has(word.form.slice(0, suffix.index))
          ? word.end - suffix[0].length
          : word.start,
      end: words[first + end].end,
    });
  };
  let passiveEnd = -1;
  let phraseEnd = -1;
  for (let i = 0; i < forms.length; i++) {
    const form = forms[i];
    const next = forms[i + 1];
    const prev = forms[i - 1];
    if (i > passiveEnd) {
      const end = usagePassiveEnd(forms, i);
      if (end >= 0) {
        const word = words[first + end];
        if (
          !/^[\p{Lu}\p{Lt}]\p{M}*\p{Ll}/u.test(text.slice(word.start, word.end))
        ) {
          emit('passive', i, end);
          passiveEnd = end;
        }
      }
    }
    const actionEnd = usageActionEnd(forms, i);
    if (actionEnd >= 0) emit('hiddenAction', i, actionEnd);
    if (
      usageWeakPairs.get(form)?.has(next) ||
      (form !== 'fast' &&
        form !== 'hard' &&
        usageWeakPairs.get(next)?.has(form))
    ) {
      emit('weakVerbUse', i, i + 1);
    }
    if (i <= phraseEnd) continue;
    const phrase = usagePhrases
      .get(form)
      ?.find(
        ({ forms: pattern, introductory }) =>
          (!introductory || i === 0) &&
          pattern.every((part, offset) => forms[i + offset] === part)
      );
    if (
      form === 'i' &&
      (next === 'think' || next === 'believe') &&
      !usageThoughtObjects.has(forms[i + 2])
    ) {
      emit('qualifier', i, i + 1);
    } else if (phrase) {
      phraseEnd = i + phrase.forms.length - 1;
      emit(phrase.type, i, phraseEnd);
    } else if (form === 'not' || form.endsWith("n't")) {
      let j = i + 1;
      if (forms[j] === 'be') j++;
      if (usageIndirect.has(forms[j])) emit('negativeOrIndirect', i, j);
      else if (forms[j] === 'able' && forms[j + 1] === 'to')
        emit('negativeOrIndirect', i, j + 1);
    } else if (
      usageHedges.has(form) &&
      next === 'of' &&
      !usageDeterminers.has(prev) &&
      (usageGradable.has(forms[i + 2]) ||
        usageAdverb(forms[i + 2] ?? '') ||
        (forms[i + 2] && (usageBe.has(prev) || usagePronouns.has(prev))))
    ) {
      emit('qualifier', i, i + 1);
    } else if (
      form === 'just' &&
      (next === 'want' || next === 'wanted' || next === 'think')
    ) {
      emit('filler', i);
    } else if (
      usageSoftDegree.has(form) &&
      (usageGradable.has(next) || usageAdverb(next ?? ''))
    ) {
      emit('intensifier', i);
    } else if (
      usageIntensifiers.has(form) &&
      next &&
      !(form === 'very' && usageIdentity(prev, next))
    ) {
      emit('intensifier', i);
    } else if (usagePositionAdverbs.has(form) && usagePostAdverb(forms, i)) {
      emit('adverb', i);
    } else if (usageAdverb(form)) {
      emit('adverb', i);
    }
  }
}

export function usage(text: string, sentence: Sentence): Issue[] {
  const { words } = sentence;
  const issues: Issue[] = [];
  for (let i = 0; i < words.length; ) {
    const first = i;
    const forms = [words[i++].form];
    while (
      i < words.length &&
      /^\s*$/.test(text.slice(words[i - 1].end, words[i].start))
    ) {
      forms.push(words[i++].form);
    }
    usageRun(text, words, first, forms, issues);
  }
  return issues;
}
