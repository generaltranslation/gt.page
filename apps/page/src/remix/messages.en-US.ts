export const changeErrors = {
  clipboard: 'Clipboard unavailable. Download the code instead.',
  unreadable: 'Could not read changes. Try importing a JSON file.',
  tooLarge: 'Choose a changes file under 512 KB.',
  unchanged: 'These edits leave the code unchanged.',
  invalidJSON:
    'Copy just the JSON changes from your AI or import its changes.json file.',
  invalidCount: 'Expected a changes file with 1 to 64 edits.',
  invalidEdit:
    'Each edit needs a valid source filename and before and after text.',
  missingFile: 'Missing source file {file}.',
  unmatched:
    'Could not match the edit in {file} exactly once. Share the latest code and try again.',
} as const;

export const compilerErrors = {
  load: 'Could not load {path}. Try reloading the editor.',
  missingEntry: 'Missing Page.tsx',
  missingExport: 'Page.tsx needs a default export',
  unavailablePackage: '{file}: unavailable package {name}',
  missingModule: '{file}: cannot find {name}',
} as const;

export const previewFrame = {
  title: 'Custom editor',
  loadError: 'Editor failed to load.',
  invalidTitle: 'Invalid document title.',
  invalidDocument: 'Expected a document.',
  emptyEdit: 'Empty document update.',
  invalidSettings: 'Invalid writing settings.',
  invalidMessage: 'Invalid editor message.',
} as const;

export const ruleErrors = {
  syntax: 'Write a valid TypeScript function named detect.',
  failed: 'The rule failed. Check detect and its return value.',
  range:
    'Use whole-character spans with integer UTF-16 offsets inside a single paragraph.',
  limit: 'The rule exceeded the time, memory or match limit.',
  unavailable: 'Could not open the rule sandbox.',
  input: 'The rule or text exceeds the size limit.',
} as const;

export const ruleStorageErrors = {
  invalid: 'Expected a writing rule.',
  id: 'Use 1–48 lowercase letters, digits or hyphens for the rule ID, starting with a letter.',
  name: 'Give the rule a name of up to {limit} characters.',
  description: 'Describe the rule in up to {limit} characters.',
  color: 'Use a six-digit hex color such as #8055cc.',
  source: 'Provide rule code of up to {limit} characters.',
  changed: 'This rule changed in another tab. Reload before trying again.',
  limit: 'You can save up to {limit} custom rules in this browser.',
  access: 'Could not access custom rules. Check site storage in your browser.',
  quota: 'Could not save the rule. Free some browser storage and try again.',
} as const;
