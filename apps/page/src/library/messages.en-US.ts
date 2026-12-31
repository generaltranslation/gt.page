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
  welcome: 'Welcome to GT Page',
  writing: 'Start writing',
  write:
    'Choose New document and start typing. The file name follows your opening words. Choose Title from the text style menu to use a title on the page as the file name. To set a fixed name, open the document menu and choose Rename.',
  checks: 'Choose writing checks',
  rules:
    'Click a highlight to read its suggestion. Click a suggestion to find it in your text. Choose the readability indicator at the top right, then Manage rules to set the grade ranges for sentence highlights or turn checks on or off.',
  storage: 'Keep your work',
  local:
    'Your drafts live on this device. Use Version history to save a snapshot before a big change. Export a backup before clearing local data.',
} as const;

export const libraryErrors = {
  googleUnsupportedEdit: {
    whatHappened: 'Google Docs can’t save this edit.',
    fix: 'Undo changes to protected paragraphs or unsupported formatting.',
    wayOut: 'To keep your edits, make a local copy if available.',
  },
  invalidDocument: {
    whatHappened: 'GT Page couldn’t read this document.',
    fix: 'Check the file format or open a backup.',
  },
  draftChanged: {
    whatHappened: 'GT Page didn’t delete this draft.',
    why: 'The saved copy has changed.',
    fix: 'Reload GT Page to review the saved copy.',
  },
  exportImage: {
    whatHappened: 'The illustration didn’t load for export.',
    fix: 'Check your connection and export the document again.',
    wayOut: 'Choose TXT to export just the text.',
  },
  quota: {
    whatHappened: 'Local storage is full.',
    fix: 'Free up space on your device before making more edits.',
    wayOut: 'Download any unsaved drafts before closing GT Page.',
  },
  access: {
    whatHappened: 'GT Page couldn’t access your local documents.',
    fix: 'Check local storage permissions and reopen GT Page.',
  },
} as const satisfies ErrorCatalog;

export const integrationMessages = {
  openingMarkdown: 'Looking for Markdown on {host}',
  openingGitHub: 'Opening {name} from GitHub',
  openingPage: 'Opening {href}',
  openingGoogle: 'Opening Google Docs',
  connectGoogle: 'Connect Google Docs',
  cancelGoogle: 'Cancel Google sign-in',
  connectingGoogle: 'Connecting',
  openGoogle: 'Connect Google Docs to open this link',
  connectHelp:
    'Sign in with a Google account that has access. Edits save directly to Google Docs.',
  viewGoogle: 'View in Google Docs',
  allowGoogle: 'Give GT Page access to this Google Doc',
  chooseGoogle: 'Choose in Google Drive',
  chooseHelp:
    'Select the document in the window that opens. If it isn’t listed, disconnect Google in the sidebar, then connect an account that has access.',
};

export const integrationErrors = {
  unsupported: {
    whatHappened: 'GT Page can’t open this link.',
    fix: 'Paste an HTTPS link to a public page, a Markdown or MDX file, or a Google Doc.',
  },
  markdown: {
    whatHappened:
      'GT Page couldn’t find a readable Markdown file at this address.',
    fix: 'Check the link or open a public .md, .mdx or .markdown file directly.',
    wayOut: 'You can also download the file and choose Import document.',
  },
  page: {
    whatHappened: 'GT Page couldn’t find a Markdown page for this link.',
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
    whatHappened: 'GT Page couldn’t read this file as Markdown or MDX.',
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

export const connectionPages = {
  chatgpt: {
    connected: 'ChatGPT connected',
    stopped: 'ChatGPT didn’t connect',
  },
  pangram: {
    connected: 'Pangram connected',
    stopped: 'Pangram didn’t connect',
  },
  google: {
    connected: 'Google Docs connected',
    stopped: 'Google Docs didn’t connect',
  },
  returnToApp: 'You can close this tab safely.',
  returnButton: 'Return to GT Page',
  retryInApp: 'Close this tab and try again in GT Page.',
  copyright: '© {year} General Translation, Inc.',
  aboutPicture: 'About this picture',
  picture: 'The Rosetta Stone',
  description:
    'The stone records one decree in Egyptian hieroglyphs, Demotic and Greek.',
  adaptation: 'Cropped and dithered by General Translation.',
} as const;

export const googleBrowser = {
  title: 'Connect Google Docs',
  help: 'Your browser needs a click to open Google sign-in.',
  signIn: 'Sign in with Google',
  cancel: 'Cancel',
  cancelled: 'Sign-in cancelled',
  pick: 'Choose a document',
  selected: 'Document selected',
  skipped: 'No document selected',
  failed: 'Couldn’t select a document',
};

export const googleErrors = {
  invalidDocument: {
    whatHappened: 'GT Page couldn’t read this Google Doc.',
    wayOut: 'Open the document directly in Google Docs.',
  },
  missingTab: {
    whatHappened: 'This Google Doc has no tab matching the link.',
    fix: 'Remove the tab ID from the link to open the first tab.',
  },
  setup: {
    whatHappened: 'Google sign-in isn’t enabled in this version of GT Page.',
    fix: 'The app owner needs to configure Google access.',
  },
  browser: {
    whatHappened: 'The browser couldn’t finish connecting to GT Page.',
    fix: 'Open GT Page and choose Connect Google Docs again.',
  },
  load: {
    whatHappened: 'Google sign-in or the file picker didn’t load.',
    fix: 'Check your connection and reconnect Google.',
  },
  auth: {
    whatHappened: 'Google sign-in didn’t finish.',
    fix: 'Try connecting Google Docs again.',
  },
  popup: {
    whatHappened: 'Your browser blocked Google sign-in.',
    fix: 'Allow pop-ups and try again.',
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
    whatHappened: 'GT Page couldn’t reach Google.',
    fix: 'Check your connection and wait a moment before trying again.',
  },
  limit: {
    whatHappened: 'Google is limiting requests.',
    fix: 'Wait a minute before trying again.',
  },
  file: {
    whatHappened: 'GT Page can’t open this file as a Google Doc.',
    fix: 'Choose a Google Docs file in Google Drive.',
  },
  revoke: {
    whatHappened: 'Google couldn’t confirm that access was revoked.',
    reassurance: 'GT Page is disconnected.',
    fix: 'Remove access for GT Page in your Google Account settings.',
  },
} as const satisfies ErrorCatalog;

export const githubErrors = {
  invalidUrl: {
    whatHappened: 'GT Page can’t open this GitHub link.',
    fix: 'Paste a link to a .md, .markdown or .mdx file on GitHub.',
  },
  missing: {
    whatHappened: 'GitHub couldn’t find a public file at this link.',
    fix: 'Check the link. For private files, connect GitHub in the GT Page desktop app.',
  },
  unavailable: {
    whatHappened: 'GT Page couldn’t download this file from GitHub.',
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

export const githubAccountErrors = {
  setup: {
    whatHappened: 'This build of GT Page isn’t configured for GitHub sign-in.',
    fix: 'Use a build with a GitHub App client ID.',
    wayOut: 'You can still open public files by link.',
  },
  login: {
    whatHappened: 'GitHub couldn’t verify your sign-in.',
    fix: 'Reconnect GitHub in the Library.',
  },
  disconnected: {
    whatHappened: 'GitHub is disconnected.',
    fix: 'Choose Connect GitHub in the desktop Library and try again.',
  },
  denied: {
    whatHappened: 'GitHub didn’t allow this request.',
    fix: 'Check that your account has access to the repository and branch.',
  },
  missing: {
    whatHappened: 'GitHub couldn’t find this file or branch.',
    fix: 'Check its path and your repository access.',
  },
  conflict: {
    whatHappened: 'The version on GitHub has changed.',
    reassurance: 'Your draft is still on this device.',
    fix: 'Review the latest version before committing.',
  },
  large: {
    whatHappened:
      'The file or repository listing exceeds the GitHub connection limit.',
    fix: 'Open a direct link to a Markdown or MDX file up to 1 MB.',
  },
  invalid: {
    whatHappened: 'GitHub couldn’t process the request.',
    fix: 'Check the repository, file and branch, then try again.',
  },
  unavailable: {
    whatHappened: 'GT Page couldn’t complete the GitHub request.',
    fix: 'Check your connection and the latest version on GitHub before trying again.',
  },
  cancelled: {
    whatHappened: 'GitHub access was cancelled.',
    fix: 'Connect again to continue.',
  },
  expired: {
    whatHappened: 'Your GitHub sign-in code expired.',
    fix: 'Try again for a new code.',
  },
} as const satisfies ErrorCatalog;

export const gitSyncErrors = {
  repo: {
    whatHappened: 'This repository address isn’t valid.',
    fix: 'Enter owner/repository or paste a GitHub repository or pull request URL.',
  },
  account: {
    whatHappened: 'This draft belongs to another GitHub account.',
    fix: 'Reconnect with the account you used to open this file.',
  },
  pull: {
    whatHappened: 'This pull request doesn’t match the selected repository.',
    fix: 'Enter an open pull request number or paste its GitHub URL.',
  },
  target: {
    whatHappened: 'The GitHub target couldn’t be verified.',
    fix: 'Open GitHub Settings and choose Repository settings to select the branch or pull request again.',
  },
  storage: {
    whatHappened: 'GT Page couldn’t save your GitHub settings.',
    fix: 'Check the available storage on this device and try again.',
  },
  path: {
    whatHappened: 'This file path isn’t valid.',
    fix: 'Enter a Markdown or MDX path such as notes/chapter.md.',
  },
  duplicate: {
    whatHappened: 'A file already uses this path.',
    fix: 'Choose a different name or open the existing file from GitHub.',
  },
  changed: {
    whatHappened: '“{path}” changed on GitHub.',
    reassurance: 'Your edits are still on this device.',
    fix: 'Open the file’s menu and choose Refresh from GitHub to keep a copy and load the latest version.',
  },
  failed: {
    whatHappened: 'GT Page couldn’t confirm the push.',
    reassurance: 'Your edits are still on this device.',
    fix: 'Check the target branch on GitHub before trying again.',
  },
  tooLarge: {
    whatHappened: 'These edits exceed the GitHub push limit.',
    fix: 'Keep each file under 1 MB and each push within 50 files and 4 MB.',
  },
} as const satisfies ErrorCatalog;

export const pangram = {
  issue: 'Likely AI-generated',
  advice: 'Pangram flagged this passage without a confidence level.',
  confidence: 'Pangram flagged this passage with {confidence} confidence.',
  levels: {
    High: 'Pangram flagged this passage with high confidence.',
    Medium: 'Pangram flagged this passage with medium confidence.',
    Low: 'Pangram flagged this passage with low confidence.',
  },
  stale: 'The text has changed. Check it again for updated results.',
  clear: 'Pangram didn’t flag any passages.',
  found: {
    one: 'Pangram flagged one passage.',
    other: 'Pangram flagged {count} passages.',
  },
  custom: 'Use the built-in editor to check this document.',
  restricted: 'This document’s sharing settings don’t allow copying its text.',
  empty: 'Write some text before checking it.',
} as const;

export const pangramErrors = {
  login: {
    whatHappened: 'GT Page couldn’t connect to Pangram.',
    fix: 'Check your connection and sign in again.',
  },
  listen: {
    whatHappened: 'GT Page couldn’t open the local sign-in page.',
    fix: 'Free up port 9465 and try again.',
  },
  expired: {
    whatHappened: 'Your Pangram session has ended.',
    fix: 'Connect Pangram again to check your text.',
  },
  credits: {
    whatHappened: 'Pangram needs API credits for this check.',
    fix: 'Check your developer balance in Pangram.',
  },
  access: {
    whatHappened: 'Pangram didn’t allow this check.',
    fix: 'Check your developer access in Pangram.',
  },
  limit: {
    whatHappened: 'Pangram is limiting requests.',
    fix: 'Wait a moment before checking again.',
  },
  storage: {
    whatHappened: 'GT Page couldn’t access your saved Pangram sign-in.',
    fix: 'Unlock your computer’s keychain and try again.',
  },
  logout: {
    whatHappened: 'GT Page disconnected but couldn’t confirm revocation.',
    fix: 'Check your connected apps in Pangram.',
  },
  invalid: {
    whatHappened: 'Pangram couldn’t check this text.',
    fix: 'Try a different length of prose, up to 200,000 characters.',
  },
  unverified: {
    whatHappened: 'GT Page couldn’t match Pangram’s results to this text.',
    fix: 'Review the original before starting another check.',
  },
  failed: {
    whatHappened: 'GT Page couldn’t finish the Pangram check.',
    fix: 'Check your connection and API usage before trying again.',
  },
} as const satisfies ErrorCatalog;
