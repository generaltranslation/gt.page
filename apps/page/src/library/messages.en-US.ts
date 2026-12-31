import type { ErrorCatalog } from '../editor/locale.ts';

export const starters = {
  alt: 'Layers of blue mountains over a glacial lake',
  opening:
    'A word can travel a long way before it reaches us. It crosses a border, loses a syllable, picks up a new meaning, and quietly settles into the language of a place it has never been.',
  landscape: 'A landscape of words',
  paths:
    'In the mountains, a path is rarely just a path. There is a word for the narrow track worn by sheep, another for the route that is taken in winter, and a third for the trail that disappears under the snow.',
  map: 'On a map, all three are represented by the same thin line. On foot, the difference matters.',
  travel: 'What travels with a word',
  grandmother:
    'My grandmother called the last light on the peaks by a name I have only ever heard in her kitchen. She said it very softly, almost as if a louder voice might put the light out.',
  sunset:
    'For years I thought the word meant sunset. Then one evening, long after the sun had gone, she pointed at a pink stripe on a distant ridge and said it again.',
  translation: 'The work of translation',
  meaning:
    'I could use a whole sentence to explain what she meant. I could describe the precise shade of pink and the way it climbs the mountain as the valley darkens.',
  ending:
    'Or I could ask you to wait here with me for a few minutes, until the light comes back.',
  title: 'The shape of language',
  notes: 'Field notes',
  ridge: 'Along the ridge',
  snow: 'The snow is gone from the south face. I can hear the water before I see the stream.',
  questions: 'Questions for the next walk',
  stream: 'How many names does the stream have?',
  road: 'Where does the old road cross it?',
  pass: 'Who still uses the high pass in spring?',
  welcome: 'Welcome to gt.page',
  writing: 'Start writing',
  write:
    'Choose New document and start typing. The file name follows your opening words. Choose Title from the text style menu to use a title on the page as the file name. To set a fixed name, open the document menu and choose Rename.',
  checks: 'Choose writing checks',
  rules:
    'Click a highlight to read its suggestion. Click a suggestion to find it in your text. Choose the readability indicator at the top right, then Manage rules to set the grade ranges for sentence highlights or turn checks on or off.',
  customize: 'Customize the editor',
  preview:
    'Choose Connect ChatGPT in the Library and describe your change in ChatGPT. Preview it on a sample essay, then ask ChatGPT to keep or discard it.',
  storage: 'Keep your work',
  local:
    'Your drafts live in this browser on this device. Use Version history to save a snapshot before a big change. Clearing site data erases local drafts and customizations.',
} as const;

export const libraryErrors = {
  googleUnsupportedEdit: {
    whatHappened: 'Google Docs can’t save this edit.',
    fix: 'Undo changes to protected paragraphs or unsupported formatting.',
    wayOut: 'To keep your edits, make a local copy if available.',
  },
  invalidDocument: {
    whatHappened: 'gt.page couldn’t read this document.',
    fix: 'Check the file format or open a backup.',
  },
  exportImage: {
    whatHappened: 'The illustration didn’t load for export.',
    fix: 'Check your connection and export the document again.',
    wayOut: 'Choose TXT to export just the text.',
  },
  quota: {
    whatHappened: 'Browser storage is full.',
    fix: 'Free up space on your device before making more edits.',
    wayOut: 'Download any unsaved drafts before closing this tab.',
  },
  access: {
    whatHappened: 'gt.page couldn’t access your local documents.',
    fix: 'Allow this site to store data in your browser.',
  },
} as const satisfies ErrorCatalog;

export const integrationMessages = {
  openingMarkdown: 'Looking for Markdown on {host}…',
  openingGitHub: 'Opening {name} from GitHub…',
  openingPage: 'Opening {href}…',
  openingGoogle: 'Opening Google Docs…',
  connectGoogle: 'Connect Google Docs',
  connectingGoogle: 'Connecting…',
  openGoogle: 'Connect Google Docs to open this link',
  connectHelp:
    'Sign in with a Google account that has access. Edits save directly to Google Docs.',
  viewGoogle: 'View in Google Docs',
  allowGoogle: 'Give gt.page access to this Google Doc',
  chooseGoogle: 'Choose in Google Drive',
  chooseHelp:
    'Select the document in the window that opens. If it isn’t listed, disconnect Google in the sidebar, then connect an account that has access.',
};

export const integrationErrors = {
  unsupported: {
    whatHappened: 'gt.page can’t open this link.',
    fix: 'Paste an HTTPS link to a public page, a Markdown or MDX file, or a Google Doc.',
  },
  markdown: {
    whatHappened:
      'gt.page couldn’t find a readable Markdown file at this address.',
    fix: 'Check the link or open a public .md, .mdx or .markdown file directly.',
    wayOut: 'You can also download the file and choose Import document.',
  },
  page: {
    whatHappened: 'gt.page couldn’t find a Markdown page for this link.',
    why: 'The site may generate this page or serve it from another repository.',
    fix: 'Check the link’s path.',
  },
  timeout: {
    whatHappened: 'The site took too long to respond.',
    fix: 'Check your connection and open the link again.',
  },
  tooLarge: {
    whatHappened: 'This file exceeds the 2 MB limit.',
    fix: 'Shorten the file or split it into smaller files.',
  },
  invalid: {
    whatHappened: 'gt.page couldn’t read this file as Markdown or MDX.',
    fix: 'Check the syntax and save the file as UTF-8.',
  },
  wrongGoogle: {
    whatHappened: 'The selected file doesn’t match the link.',
    fix: 'Choose the linked document in Google Drive.',
  },
} as const satisfies ErrorCatalog;

export const google = {
  untitledTab: 'Untitled tab',
  image: 'Image',
  object: 'Embedded object',
  footnote: 'Footnote',
  noteNumber: 'Footnote {number}',
  header: 'Header',
  footer: 'Footer',
  equation: 'Equation',
  pageBreak: 'Page break',
  columnBreak: 'Column break',
  date: 'Date',
} as const;

export const googleErrors = {
  invalidDocument: {
    whatHappened: 'gt.page couldn’t read this Google Doc.',
    wayOut: 'Open the document directly in Google Docs.',
  },
  missingTab: {
    whatHappened: 'This Google Doc has no tab matching the link.',
    fix: 'Remove the tab ID from the link to open the first tab.',
  },
  setup: {
    whatHappened: 'Google sign-in isn’t enabled on this site.',
    wayOut: 'Open the document directly in Google Docs.',
  },
  load: {
    whatHappened: 'Google sign-in or the file picker didn’t load.',
    fix: 'Check your connection and reconnect Google.',
  },
  auth: {
    whatHappened: 'Google sign-in didn’t finish.',
    fix: 'Allow pop-ups for gt.page and sign in again.',
  },
  expired: {
    whatHappened: 'Your Google session ended.',
    fix: 'Reconnect Google to continue.',
  },
  denied: {
    whatHappened: 'Google denied access to this document.',
    fix: 'Check the sharing permissions for your Google account.',
  },
  missing: {
    whatHappened: 'Google couldn’t find this document.',
    fix: 'Check the link or ask the owner to share it with you.',
  },
  conflict: {
    whatHappened: 'The Google Doc changed before your edits could be saved.',
    fix: 'Review the latest version in Google Docs before editing further.',
  },
  invalid: {
    whatHappened: 'Google couldn’t apply these changes.',
    fix: 'Check your edits and resubmit them.',
  },
  unavailable: {
    whatHappened: 'gt.page couldn’t reach Google.',
    fix: 'Check your connection and wait a moment before trying again.',
  },
  limit: {
    whatHappened: 'Google is limiting requests.',
    fix: 'Wait a minute before trying again.',
  },
  file: {
    whatHappened: 'gt.page can’t open this file as a Google Doc.',
    fix: 'Choose a Google Docs file in Google Drive.',
  },
  revoke: {
    whatHappened: 'Google couldn’t confirm that access was revoked.',
    reassurance: 'This tab is disconnected.',
    fix: 'Remove access for gt.page in your Google Account settings.',
  },
} as const satisfies ErrorCatalog;

export const githubErrors = {
  invalidUrl: {
    whatHappened: 'gt.page can’t open this GitHub link.',
    fix: 'Paste a link to a .md, .markdown or .mdx file on GitHub.',
  },
  missing: {
    whatHappened: 'GitHub couldn’t find a public file at this link.',
    fix: 'Check the link or sign in if the repository is private.',
  },
  inaccessible: {
    whatHappened: 'GitHub couldn’t open this file for @{login}.',
    fix: 'Check the link and repository permissions.',
    wayOut: 'You can also sign in with another account.',
  },
  unavailable: {
    whatHappened: 'gt.page couldn’t download this file from GitHub.',
    fix: 'Check your connection and open the link again.',
  },
  limit: {
    whatHappened: 'GitHub is limiting requests.',
    fix: 'Wait a few minutes before trying again.',
  },
  timeout: {
    whatHappened: 'GitHub took too long to respond.',
    fix: 'Check your connection and retry the request.',
  },
} as const satisfies ErrorCatalog;

export const githubAuth = {
  return: 'Return to gt.page to continue. You can close this window.',
} as const;

export const githubAuthErrors = {
  blocked: {
    whatHappened: 'The GitHub sign-in window didn’t open.',
    fix: 'Allow pop-ups for gt.page and sign in again.',
  },
  failed: {
    whatHappened: 'GitHub sign-in didn’t finish.',
    fix: 'Sign in again and follow the prompts in the GitHub window.',
  },
  token: {
    whatHappened: 'GitHub didn’t accept this token.',
    fix: 'Check that you copied all of it and that it hasn’t expired.',
  },
} as const satisfies ErrorCatalog;

export const githubCommitErrors = {
  auth: {
    whatHappened: 'GitHub couldn’t verify your account.',
    fix: 'Sign in to GitHub again.',
  },
  denied: {
    whatHappened: 'GitHub denied access to this repository.',
    fix: 'Check your write access, the organization’s app policy and whether the branch allows direct commits.',
  },
  missing: {
    whatHappened: 'GitHub couldn’t find this file.',
    fix: 'Check the branch, file path and repository access.',
  },
  branch: {
    whatHappened: 'This link doesn’t identify a unique GitHub branch.',
    why: 'Tags and commit links are read-only.',
    fix: 'Open the file on a branch with a unique name.',
  },
  conflict: {
    whatHappened: 'The file changed on GitHub.',
    fix: 'Review the latest version before committing your edits.',
  },
  rejected: {
    whatHappened: 'GitHub rejected the commit.',
    fix: 'Check the repository rules and whether this branch requires a pull request.',
  },
  emptyCommitMessage: {
    whatHappened: 'The commit message is empty.',
    fix: 'Enter a short description of your changes.',
  },
  unavailable: {
    whatHappened: 'gt.page couldn’t reach GitHub.',
    fix: 'Check your connection and retry the request.',
  },
  unconfirmed: {
    whatHappened: 'gt.page couldn’t confirm the commit.',
    fix: 'Check the file on GitHub before trying again.',
  },
} as const satisfies ErrorCatalog;
