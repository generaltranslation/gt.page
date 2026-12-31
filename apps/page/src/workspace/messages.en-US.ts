import type { ErrorCatalog } from '../editor/locale.ts';

export const workspace = {
  pageTitle: '{title} · gt.page',
  refresh: 'Refresh gt.page',
  confirmRefresh: 'Unsaved changes may be lost. Refresh the page?',
  toggleLibrary: 'Toggle library',
  closeLibrary: 'Close library',
  untitledHeading: 'Untitled heading',
  rename: 'Rename',
  copyTitle: '{title} (copy)',
  duplicate: 'Duplicate',
  storage: 'Stored in this browser',
  status: { saving: 'Saving', saved: 'Saved', unsaved: 'Unsaved' },
  preview: 'Preview · Sample document',
  toggleWriting: 'Toggle writing suggestions',
  keepPreview: 'Keep changes',
  discardPreview: 'Discard',
  keepNotice: 'A saved editor can read and edit local documents you open.',
  undoEditor: 'Undo editor change',
  newDocument: 'New document',
  connectChatGPT: 'Connect ChatGPT',
  documents: 'Documents',
  page: 'gt.page document',
  googleDocs: 'Google Docs',
  fileInfo: '{title} · {type}',
  documentActions: 'More actions for “{title}”',
  reorder: 'Drag to reorder or press Alt + ↑ or Alt + ↓',
  moved: 'Moved “{title}” to position {position} of {count}.',
  outline: 'Outline',
  importDocument: 'Import document',
  md: 'MD',
  mdx: 'MDX',
  txt: 'TXT',
  copyMdx: 'Copy as MDX',
  copiedMdx: 'MDX copied',
  downloadMdx: 'Download MDX',
  downloadMarkdown: 'Download Markdown',
  github: 'GitHub',
  viewGithub: 'View on GitHub',
  toggleTheme: 'Toggle theme',
  dark: 'Dark mode',
  light: 'Light mode',
  restore: 'Restore default editor',
  dismiss: 'Dismiss',
} as const;

export const folders = {
  new: 'New folder',
  newIn: 'New folder in “{title}”',
  create: 'Create',
  name: 'Folder name',
  rename: 'Rename folder',
  full: 'Not empty',
  notEmpty: 'Move the contents out of this folder before deleting it.',
  moveTitle: 'Move “{title}” to',
  current: 'Current',
  destination: 'Destination folder',
  move: 'Move',
} as const;

export const dialogTitles = {
  rename: 'Rename document',
  history: 'Version history',
  delete: 'Delete document',
} as const;

export const dialog = {
  name: 'Document name',
  deleteTitle: 'Delete “{title}”?',
  deleteDetail: 'Its saved versions will be deleted too. You can’t undo this.',
  explainHistory:
    'Keeps your {limit} latest snapshots on this device. Restoring one saves your current draft first.',
  noSnapshots: 'No snapshots yet.',
  unchanged: 'No changes to save',
  snapshot: 'Save snapshot',
  restore: 'Restore',
} as const;

export const drive = {
  highlight: 'Highlight incoming edits',
  reconnect: 'Reconnect Google',
  disconnect: 'Disconnect Google',
  close: 'Close',
  open: 'Open Google Doc',
  opening: 'Opening…',
  discard: 'Discard edits',
  noEdits: 'No edits',
  discardTitle: 'Discard unsaved edits to “{title}”?',
  discardDetail:
    'This tab will go back to the version in Google Docs. You can’t undo this.',
  saved: 'Saved to Google',
  paused: 'Updates paused',
  viewing: 'Google Docs · View only',
  changed: 'Unsaved edits',
  saving: 'Saving…',
  refresh: 'Refresh',
  localCopy: 'Make a local copy',
  copyHint:
    'Copy this tab with image descriptions and without comment threads.',
  copyTitle: '{title} (local copy)',
  tabs: 'Document tabs',
  comments: 'Comments',
  closeComments: 'Close comments',
  loadingComments: 'Loading comments…',
  noComments: 'No comments yet.',
  anonymous: 'Anonymous',
  resolved: 'Resolved',
  addComment: 'Add comment',
  addShortcut: 'Add comment (⌘/Ctrl + Alt + M)',
  post: 'Comment',
  newComment: 'Write a comment…',
  useQuote: 'Use a file comment',
  quoteOnly: 'Google will show this as a file comment with the selected quote.',
  reply: 'Reply',
  writeReply: 'Write a reply…',
  editPost: 'Edit',
  editText: 'Edit comment',
  savePost: 'Save',
  posting: 'Posting…',
  resolve: 'Resolve',
  reopen: 'Reopen',
  remove: 'Delete',
  deleteThread: 'Delete this comment and its replies?',
  deleteReply: 'Delete this reply?',
  viewOnly: 'You can view comments on this document.',
  showResolved: 'Show resolved comments',
  hideResolved: 'Hide resolved comments',
  selectedText: 'Go to highlighted text',
  retryComment: 'Check the thread in Google before posting again.',
  retry: 'Try again',
  review:
    'Suggested insertions are underlined in green. Suggested deletions are crossed out in red.',
} as const;

export const chatgpt = {
  chatPrompt:
    'Use the gt.page site tools in the open browser tab. For custom writing checks, use list_rules and create_rule or update_rule. Preview on a sample and only save when I say “keep it”. Reuse the open tab for follow-ups.\n{url}\n\n',
  copyPrompt: 'Copy prompt instead',
  copied: 'Copied',
  connecting: 'Connecting…',
  waiting:
    'Add your request in the desktop app and send it within 5 minutes. Keep this tab open.',
  opened: 'Send your request in the desktop app. Changes stay in its browser.',
  connected: 'Connected to this tab. Only keep edits you trust.',
  disconnectChat: 'Disconnect ChatGPT',
  cancel: 'Cancel',
  opening: 'Connecting to your editor…',
} as const;

export const paired = {
  heading: 'gt.page editor tools',
  connected: 'Connected',
  help: 'Changes appear on a sample in the connected gt.page tab. Only keep changes the user approves.',
  loading: 'Loading editor…',
  working: 'Updating editor…',
  rendering: 'Opening preview…',
  previewReady: 'Preview ready in the connected tab',
  ruleReady: 'Rule preview ready in the connected tab',
  saved: 'Using the saved editor',
  active: 'Using the default editor',
  file: 'Source file',
  source: 'Editor source',
  find: 'Find unique text',
  replace: 'Replace with',
  preview: 'Preview change',
  change: 'Replace text in {file}',
  line: 'Line {line}',
  previous: 'Previous',
  next: 'Next',
} as const;

export const rulePreview = {
  label: 'Rule preview',
  discard: 'Discard',
  keep: 'Keep rule',
  sample: 'Sample text',
  matches: { one: '{count} match', other: '{count} matches' },
  source: 'Rule code',
  storage:
    'Keeping this rule saves it in this browser. You can turn it on or off in Manage rules.',
} as const;

export const workspaceErrors = {
  order: {
    whatHappened: 'The browser couldn’t save the document order.',
    fix: 'Allow site storage and reorder the documents again.',
  },
  folders: {
    whatHappened: 'The folder layout couldn’t be saved.',
    fix: 'Check browser storage before organizing more files.',
  },
  starter: {
    whatHappened: 'The starter documents didn’t load.',
    fix: 'Refresh gt.page to load the library again.',
  },
  save: {
    whatHappened: 'The browser couldn’t save this draft.',
    wayOut: 'Download a copy before closing this tab.',
  },
  theme: {
    whatHappened: 'The browser couldn’t save your theme.',
    reassurance: 'Your choice still applies in this tab.',
    fix: 'Allow site storage to remember it next time.',
  },
  rules: {
    whatHappened: 'The browser couldn’t save your writing settings.',
    reassurance: 'They still apply in this tab.',
    fix: 'Allow site storage to keep them next time.',
  },
  oldEditor: {
    whatHappened: 'Your saved editor uses an older document format.',
    reassurance: 'The default editor is active.',
    wayOut: 'Use the editor tools to inspect your saved code.',
  },
  import: {
    whatHappened: 'gt.page couldn’t import this file.',
    fix: 'Choose a Markdown, MDX, plain text or gt.page JSON file.',
  },
  copyMdx: {
    whatHappened: 'The MDX wasn’t copied.',
    fix: 'Allow clipboard access for gt.page.',
    wayOut: 'You can also download the MDX file.',
  },
  download: {
    whatHappened: 'The document didn’t download.',
    fix: 'Check that your browser allows downloads from gt.page.',
    wayOut: 'You can also choose Copy as MDX.',
  },
  link: {
    whatHappened: 'gt.page couldn’t open the linked document.',
    fix: 'Check the link and your access to the file.',
  },
  address: {
    whatHappened: 'The address bar still shows the previous link.',
    fix: 'Open the original document to copy its link.',
  },
} as const satisfies ErrorCatalog;

export const folderErrors = {
  empty: {
    whatHappened: 'The folder name is empty.',
    fix: 'Enter a name for the folder.',
  },
  reserved: {
    whatHappened: 'The folder names “.” and “..” are reserved.',
    fix: 'Choose a different name.',
  },
  slash: {
    whatHappened: 'Folder names can’t contain a slash.',
    fix: 'Replace “/” with a space or hyphen.',
  },
  invalid: {
    whatHappened: 'The folder name contains hidden characters.',
    fix: 'Retype the name without extra spaces or line breaks.',
  },
  taken: {
    whatHappened: 'A folder with this name already exists here.',
    fix: 'Choose a different name.',
  },
  destinationTaken: {
    whatHappened: 'The destination already has a folder with this name.',
    fix: 'Choose another destination or rename the folder before moving it.',
  },
} as const satisfies ErrorCatalog;

export const driveErrors = {
  unsaved: {
    whatHappened: 'Google hasn’t saved all your edits.',
    fix: 'Wait for the document to sync before switching.',
    wayOut: 'If copying is allowed, you can make a local copy.',
  },
  changes: {
    whatHappened: 'The original changed in Google Docs.',
    reassurance: 'Your edits are still in this tab.',
    fix: 'Make a local copy if you want to keep your edits.',
    wayOut: 'Otherwise, discard them to load the latest version.',
  },
  changesRestricted: {
    whatHappened: 'The original changed in Google Docs.',
    why: 'This file doesn’t allow local copies.',
    reassurance: 'Your edits are still in this tab.',
    fix: 'Keep this tab open and ask the owner for permission to copy.',
  },
  unavailable: {
    whatHappened: 'You can no longer edit this Google Doc.',
    reassurance: 'Your edits are still in this tab.',
    fix: 'Ask the owner for edit access.',
  },
  unsent: {
    whatHappened: 'Your comment is still pending.',
    fix: 'Post or cancel it before switching documents.',
  },
  selectionChanged: {
    whatHappened: 'The document changed while you were writing.',
    wayOut: 'Keep the quote in a file comment.',
  },
  tooLong: {
    whatHappened: 'This comment exceeds Google’s 2,048-byte limit.',
    fix: 'Shorten it or split it into two comments.',
  },
  missingThread: {
    whatHappened: 'This thread is no longer available.',
    wayOut: 'Copy your text into a new comment.',
  },
} as const satisfies ErrorCatalog;

export const connectionErrors = {
  failedCopy: {
    whatHappened: 'The prompt wasn’t copied.',
    fix: 'Allow clipboard access and copy the prompt again.',
  },
  failed: {
    whatHappened: 'ChatGPT isn’t connected.',
    fix: 'Choose Connect ChatGPT to reconnect.',
  },
  linkExpired: {
    whatHappened: 'This connection link is unavailable.',
    fix: 'Get a new link from the gt.page Library.',
  },
  lost: {
    whatHappened: 'The editor connection closed.',
    fix: 'Reconnect from the original gt.page tab.',
  },
  previewFailed: {
    whatHappened: 'The editor preview couldn’t open.',
    fix: 'Discard the preview and revise the change.',
  },
} as const satisfies ErrorCatalog;
