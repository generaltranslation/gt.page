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
    'Click a highlight to read its suggestion. Click a suggestion to find it in your text. Choose the readability indicator at the top right, then Manage rules to change the reading target or turn checks on or off.',
  customize: 'Customize the editor',
  preview:
    'Choose Connect ChatGPT in the Library and describe your change in ChatGPT. Preview it on a sample essay, then ask ChatGPT to keep or discard it.',
  storage: 'Keep your work',
  local:
    'Your drafts live in this browser on this device. Use Version history to save a snapshot before a big change. Clearing site data erases local drafts and customizations.',
} as const;

export const libraryErrors = {
  googleUnsupportedEdit:
    'Google Docs can’t save this edit. Undo changes to protected paragraphs or unsupported formatting, or keep a local copy.',
  invalidDocument: 'Invalid document',
  exportImage: 'Could not include the illustration in the export.',
  quota: 'Browser storage is full. Free up space and try again.',
  access:
    'Could not access local documents. Check that site storage is enabled and try again.',
} as const;

export const google = {
  invalidDocument: 'Could not read this Google Doc.',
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
  setup: 'Google sign-in isn’t enabled on this site yet.',
  load: 'Couldn’t load Google sign-in or the file picker. Check your connection and try again.',
  auth: 'Google sign-in didn’t finish. Allow pop-ups and try again.',
  expired: 'Reconnect Google to continue.',
  denied: 'Google denied access. Check the file permissions and try again.',
  missing:
    'This Google Doc could not be found or is no longer shared with you.',
  conflict: 'The Google Doc changed before your edits could be saved.',
  invalid: 'Google couldn’t apply these changes. Your version is still here.',
  unavailable: 'Couldn’t reach Google. Try again shortly.',
  limit: 'Google’s rate limit was reached. Try again in a minute.',
  file: 'Select a Google Docs file.',
  revoke:
    'Disconnected locally. Remove access from your Google account to finish revoking permission.',
} as const;

export const githubErrors = {
  invalidUrl: 'Use a public GitHub link to a .md, .markdown or .mdx file.',
  missing:
    'Couldn’t find this GitHub file. Check the link and make sure the repository is public.',
  unavailable:
    'Couldn’t download this file from GitHub. Check your connection and try again.',
  limit: 'GitHub is limiting requests. Try again in a few minutes.',
  timeout: 'GitHub took too long to respond. Try again.',
  tooLarge: 'Choose a GitHub Markdown file no larger than 2 MB.',
  invalid:
    'Couldn’t read this file. Check that it contains valid UTF-8 Markdown or MDX.',
} as const;
