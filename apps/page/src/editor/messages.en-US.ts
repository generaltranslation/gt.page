import type { ErrorCatalog } from './locale.ts';

// Translate visible text only. Keep object keys, placeholders and shortcut symbols intact.
export const editor = {
  untitled: 'Untitled',
  startWriting: 'Start writing…',
  document: 'Document body',
  cancel: 'Cancel',
  close: 'Close',
  search: 'Search',
  noMatches: 'No matches',
  delete: 'Delete',
  discardChanges: 'Discard your changes?',
  keepEditing: 'Keep editing',
  discard: 'Discard',
  removeLink: 'Remove link',
  words: { one: '{count} word', other: '{count} words' },
} as const;

export const panels = {
  writing: 'Writing',
  library: 'Library',
  resize: 'Resize {panel}',
  reset: 'Resize {panel} · Double-click to reset',
  width: { one: '{count} pixel', other: '{count} pixels' },
} as const;

export const toolbar = {
  formatting: 'Formatting',
  textStyle: 'Text style',
  fontSize: 'Font size',
  decreaseFontSize: 'Decrease font size',
  increaseFontSize: 'Increase font size',
  fontSizeRange: 'Enter a size from {min} to {max} points.',
  title: 'Title',
  normal: 'Normal text',
  heading: 'Heading {level}',
  codeBlock: 'Code block',
  mdxSource: 'MDX source',
  mdx: 'Insert JSX or edit MDX source',
  undo: 'Undo (⌘Z)',
  redo: 'Redo (⇧⌘Z)',
  bold: 'Bold (⌘B)',
  italic: 'Italic (⌘I)',
  underline: 'Underline (⌘U)',
  strike: 'Strikethrough',
  link: 'Link',
  insertImage: 'Insert image',
  chooseImage: 'Choose image',
  bulletList: 'Bulleted list',
  numberedList: 'Numbered list',
  blockQuote: 'Block quote',
  inlineCode: 'Inline code',
  divider: 'Divider',
  pasteUrl: 'Paste a link or enter an email',
  linkText: 'Text',
  linkAddress: 'Link address',
  applyLink: 'Apply link',
  apply: 'Apply',
} as const;

export const mdx = {
  source: 'Edit JSX source',
  editSource: 'Edit “{name}” source',
  document: 'Document source',
  editDocument: 'Edit document source',
  insert: 'Insert JSX',
  insertTabs: 'Insert tabs',
  component: 'Component',
  fragment: 'Fragment',
  tabs: 'Tabs',
  tab: 'Tab {number}',
  add: 'Add tab',
  rename: 'Rename tab',
  remove: 'Delete tab “{label}”',
  label: 'Tab name',
  select: 'Select or drag component',
  actions: 'Component actions',
  deleteGroup: 'Delete tab group',
  renameItem: 'Rename',
  itemName: 'Name',
  description: 'Card description',
  playVideo: 'Play video from {host}',
  delete: 'Delete component',
  apply: 'Apply changes',
  code: 'MDX source',
  example: 'Write here.',
  location: 'Line {line}, column {column}',
  loadFailed: 'The MDX editor didn’t load',
  loadHelp:
    'Check your connection and try again. If that doesn’t work, reload the page.',
  retry: 'Try again',
  loading: 'Loading',
} as const;

export const editMenu = {
  actions: 'Editing actions',
  cut: 'Cut',
  copy: 'Copy',
  paste: 'Paste',
  pastePlain: 'Paste without formatting',
  deleteImage: 'Delete image',
  deleteDivider: 'Delete divider',
  selectAll: 'Select all',
  showSuggestion: 'Show writing suggestion',
  openLink: 'Open link',
  copyLink: 'Copy link',
  editLink: 'Edit link',
  insertLink: 'Insert link',
  clearFormatting: 'Clear formatting',
  undo: 'Undo',
  redo: 'Redo',
} as const;

export const writing = {
  analysis: 'Writing analysis',
  back: 'Back',
  rules: 'Writing rules',
  close: 'Close writing analysis',
  readability: 'Readability',
  indicator: 'Readability · {grade} · {level}',
  grade: 'Grade {score}',
  veryEasy: 'Very easy',
  easy: 'Easy',
  moderate: 'Moderate',
  difficult: 'Difficult',
  suggestions: 'Suggestions',
  requestFix: 'Suggest fix',
  requestFixHelp:
    'For large documents or many comments, GT Page only asks ChatGPT about the fixes you request. Drafting and review use your ChatGPT plan.',
  fixQueued: 'Waiting for ChatGPT',
  suggestedFix: 'Suggested fix',
  fixing: 'Drafting a fix',
  findingSaved: 'Checking for a saved fix',
  reviewing: 'Checking the rewrite',
  dismiss: 'Dismiss comment',
  removeText: 'Remove “{text}”',
  replaceText: 'Replace “{text}” with',
  apply: 'Apply',
  retry: 'Try again',
  noSuggestions: 'No suggestions right now.',
  show: 'Show in document',
  match: '“{text}”',
  manage: 'Manage rules',
  customRules: 'Custom rules',
  sentenceDifficulty: 'Sentence difficulty',
  accessible: 'Accessible',
  normal: 'Normal',
  technical: 'Technical',
  fromGrade: 'From grade {score}',
  checks: 'Checks',
} as const;

export const checkMessages = {
  'difficulty.hard': [
    'Hard to read',
    'Try splitting the sentence at a natural pause.',
  ],
  'difficulty.veryHard': [
    'Very hard to read',
    'Give each main idea its own sentence.',
  ],
  'english.adverb': [
    'Adverbs',
    'See if a more precise verb can carry the meaning.',
  ],
  'english.passive': [
    'Passive voice',
    'Consider naming who performed the action.',
  ],
  'english.complex': [
    'Complex wording',
    'Try a simpler expression that means the same thing.',
  ],
  'english.qualifier': [
    'Qualifiers',
    'Keep this word if the uncertainty matters.',
  ],
  'english.intensifier': [
    'Intensifiers',
    'Consider a stronger word that can stand on its own.',
  ],
  'english.filler': [
    'Filler words',
    'Would the sentence still work without this phrase?',
  ],
  'english.weakVerbUse': ['Weak verbs', 'Try a more specific verb.'],
  'english.hiddenAction': [
    'Hidden actions',
    'See if a direct verb could replace the noun phrase.',
  ],
  'english.negativeOrIndirect': [
    'Indirect wording',
    'Try stating the idea directly.',
  ],
} as const;

export const editorErrors = {
  mdx: {
    whatHappened: 'This source isn’t valid MDX.',
    fix: 'Check the JSX tags, quotes and braces.',
  },
  jsx: {
    whatHappened: 'This source doesn’t form a single JSX element.',
    fix: 'Enter one element or wrap multiple elements in a fragment.',
  },
  video: {
    whatHappened: 'The video didn’t play.',
    fix: 'Open it in a new tab.',
  },
  mdxLoad: {
    whatHappened: 'The MDX editor didn’t load.',
    fix: 'Check your connection and reopen the document.',
  },
  mdxChanged: {
    whatHappened: 'The document changed while you were editing the source.',
    fix: 'Copy your changes and reopen the source editor.',
  },
  tabName: {
    whatHappened: 'This tab name isn’t available.',
    fix: 'Enter a unique name on one line.',
  },
  invalidHeading: {
    whatHappened: 'The heading level is out of range.',
    fix: 'Choose a whole number from 1 to 6.',
  },
  invalidFormat: {
    whatHappened: 'The editor doesn’t recognize this document format.',
    fix: 'Set the document format to “page” or “mdx”.',
  },
  invalidFontSize: {
    whatHappened: 'The font size is out of range.',
    fix: 'Use a size from {min} to {max} points.',
  },
  invalidUrl: {
    whatHappened: 'GT Page can’t use this link format.',
    fix: 'Enter a web address or email address.',
  },
  invalidImage: {
    whatHappened: 'GT Page can’t insert this image format.',
    fix: 'Choose a PNG, JPG, WebP or GIF.',
  },
  imageTooLarge: {
    whatHappened: 'This image exceeds the 8 MB limit.',
    fix: 'Compress the image or choose a smaller file.',
  },
  readImage: {
    whatHappened: 'The browser couldn’t read this image.',
    fix: 'Check that the file opens on your device or choose another image.',
  },
  copyAddress: {
    whatHappened: 'The link wasn’t copied.',
    fix: 'Select the address and press {keys}.',
  },
  ruleError: {
    whatHappened: 'This rule couldn’t run on the document.',
    fix: 'Turn off the rule in Manage rules.',
  },
} as const satisfies ErrorCatalog;

export const clipboardErrors = {
  cut: {
    whatHappened: 'The selection wasn’t cut.',
    fix: 'Press {keys} to cut.',
  },
  copy: {
    whatHappened: 'The selection wasn’t copied.',
    fix: 'Press {keys} to copy.',
  },
  paste: { whatHappened: 'Nothing was pasted.', fix: 'Press {keys} to paste.' },
  pastePlain: {
    whatHappened: 'Nothing was pasted.',
    fix: 'Press {keys} to paste without formatting.',
  },
} as const satisfies ErrorCatalog;

export const writingErrors = {
  fix: {
    whatHappened: 'ChatGPT couldn’t suggest a fix.',
    fix: 'Try again or choose Connect ChatGPT in the Library to check your account.',
  },
  one: {
    whatHappened: 'One custom rule couldn’t run.',
    fix: 'Open Manage rules to see which one.',
  },
  other: {
    whatHappened: '{count} custom rules couldn’t run.',
    fix: 'Open Manage rules to see which ones.',
  },
} as const satisfies ErrorCatalog;
