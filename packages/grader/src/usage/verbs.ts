import {
  usageTerms,
  usageDeterminers,
  usageAdverb,
  usageAdjuncts,
  usageTimes,
  usagePronouns,
} from './words.js';
import type { UsageDetector } from './run.js';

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

export const weakVerbUse: UsageDetector = ({ forms }, report) => {
  for (let i = 0; i < forms.length - 1; i++) {
    const form = forms[i];
    const next = forms[i + 1];
    if (
      usageWeakPairs.get(form)?.has(next) ||
      (form !== 'fast' &&
        form !== 'hard' &&
        usageWeakPairs.get(next)?.has(form))
    )
      report(i, i + 1);
  }
};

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
const usageActionModifiers = usageTerms(
  'better brief careful close closer complete detailed difficult final formal full further immediate important informed initial necessary new quick thorough'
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

export const hiddenAction: UsageDetector = ({ forms }, report) => {
  for (let i = 0; i < forms.length - 1; i++) {
    const end = usageActionEnd(forms, i);
    if (end >= 0) report(i, end);
  }
};
