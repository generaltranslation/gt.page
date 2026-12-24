export const checks: Record<string, [string, string]> = {
  hard: ['Hard to read', 'Try splitting the sentence at a natural pause.'],
  veryHard: ['Very hard to read', 'Give each main idea its own sentence.'],
  adverb: ['Adverbs', 'See if a more precise verb can carry the meaning.'],
  passive: ['Passive voice', 'Consider naming who performed the action.'],
  complex: ['Complex wording', 'Try a simpler expression that means the same thing.'],
  qualifier: ['Qualifiers', 'Keep this word if the uncertainty matters.'],
  intensifier: ['Intensifiers', 'Consider a stronger word that can stand on its own.'],
  filler: ['Filler words', 'Would the sentence still work without this phrase?'],
  weakVerbUse: ['Weak verbs', 'Try a more specific verb.'],
  hiddenAction: ['Hidden actions', 'See if a direct verb could replace the noun phrase.'],
  negativeOrIndirect: ['Indirect wording', 'Try stating the idea directly.'],
  custom: ['Custom rules', 'This phrase matches one of your writing rules.'],
}
