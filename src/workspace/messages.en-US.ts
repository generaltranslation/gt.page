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
  previewFailed: 'Preview failed.',
  undoEditor: 'Undo editor change',
  newDocument: 'New document',
  connectChatGPT: 'Connect ChatGPT',
  documents: 'Documents',
  documentActions: 'More actions for “{title}”',
  reorder: 'Drag to reorder or press Alt + ↑ or Alt + ↓',
  moved: 'Moved “{title}” to position {position} of {count}.',
  outline: 'Outline',
  importDocument: 'Import document',
  github: 'GitHub',
  toggleTheme: 'Toggle theme',
  dark: 'Dark mode',
  light: 'Light mode',
  restore: 'Restore default editor',
  dismiss: 'Dismiss',
} as const;

export const problems = {
  order: 'The document order could not be saved in this browser.',
  starter: 'No starter documents available.',
  theme: 'Theme could not be saved.',
  rules: 'Writing rules could not be saved.',
  editor: 'Unable to store the custom editor. Check available browser storage.',
  oldEditor:
    'Your saved editor uses the old title format. The default editor is active. You can still inspect its source with editor tools.',
  import: 'Choose a valid gt.page JSON or plain text file.',
} as const;

export const dialogTitles = {
  rename: 'Rename document',
  history: 'Version history',
  delete: 'Delete document',
} as const;

export const dialog = {
  close: 'Close',
  name: 'Document name',
  confirmDelete:
    'Delete “{title}” and all its saved versions from this browser? This can’t be undone.',
  explainHistory:
    'Save up to {limit} snapshots on this device. Restoring a version saves a copy of your current draft first.',
  snapshot: 'Save snapshot',
  restore: 'Restore',
} as const;

export const drive = {
  highlight: 'Highlight incoming edits',
  loading: 'Opening Google Docs…',
  connect: 'Connect Google Docs',
  reconnect: 'Reconnect Google',
  disconnect: 'Disconnect Google',
  close: 'Close Google Doc',
  discard: 'Discard edits',
  discardTitle: 'Discard unsaved edits?',
  discardDetail:
    'Your edits to “{title}” will be lost. The original in Google Docs will stay as it is.',
  unsaved:
    'Some edits are still unsaved. Wait for Google to sync, make a local copy or discard the edits before switching.',
  saved: 'Saved to Google',
  paused: 'Updates paused',
  viewing: 'Google Docs · View only',
  changed: 'Unsaved edits',
  saving: 'Saving…',
  refresh: 'Refresh from Google',
  localCopy: 'Make a local copy',
  copyHint:
    'Copy this tab with image descriptions and without comment threads.',
  copyTitle: '{title} (local copy)',
  changes:
    'The original changed. Your edits are still here. Keep a local copy or discard them to load the latest version.',
  unavailable: 'This document is no longer editable.',
  tabs: 'Document tabs',
  comments: 'Comments',
  closeComments: 'Close comments',
  loadingComments: 'Loading comments…',
  noComments: 'No comments yet.',
  anonymous: 'Anonymous',
  resolved: 'Resolved',
  unsent: 'Post or cancel your comment before switching documents.',
  addComment: 'Add comment',
  addShortcut: 'Add comment (⌘/Ctrl + Alt + M)',
  post: 'Comment',
  newComment: 'Write a comment…',
  selectionChanged:
    'The document changed while you were writing. You can keep the quote in a file comment.',
  useQuote: 'Use a file comment',
  quoteOnly: 'Google will show this as a file comment with the selected quote.',
  tooLong: 'Shorten your comment to fit Google’s 2,048-byte limit.',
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
  missingThread: 'This thread is no longer available.',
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
  failedCopy: 'Allow clipboard access and try again.',
  connecting: 'Connecting…',
  waiting:
    'Add your request in the desktop app and send it within 5 minutes. Keep this tab open.',
  opened: 'Send your request in the desktop app. Changes stay in its browser.',
  connected: 'Connected to this tab. Only keep edits you trust.',
  failed: 'Connection expired or unavailable. Click to reconnect.',
  disconnectChat: 'Disconnect ChatGPT',
  cancel: 'Cancel',
  opening: 'Connecting to your editor…',
  linkExpired:
    'This link is unavailable. Connect again from the gt.page Library.',
} as const;

export const paired = {
  heading: 'gt.page editor tools',
  connected: 'Connected',
  lost: 'Connection lost. Reconnect from the original gt.page tab.',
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
