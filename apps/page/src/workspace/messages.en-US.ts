import type { ErrorCatalog } from '../editor/locale.ts';

export const workspace = {
  downloadMac: 'Download for macOS',
  downloadWindows: 'Download for Windows',
  downloadLinux: 'Download for Linux',
  downloadPage: 'Download GT Page',
  connect: 'Connect',
  connected: 'Connected',
  disconnect: 'Disconnect',
  done: 'Done',
  desktopHelp: 'Connect ChatGPT, GitHub and Pangram in the GT Page desktop app',
  pageTitle: '{title} · GT Page',
  refresh: 'Refresh GT Page',
  toggleLibrary: 'Toggle library',
  closeLibrary: 'Close library',
  untitledHeading: 'Untitled heading',
  rename: 'Rename',
  loadFailed: 'This dialog didn’t load',
  loadHelp:
    'Check your connection and try again. If that doesn’t work, reload GT Page.',
  retry: 'Try again',
  loading: 'Loading',
  copyTitle: '{title} (copy)',
  duplicate: 'Duplicate',
  storage: 'Stored on this device',
  status: { saving: 'Saving', saved: 'Saved', unsaved: 'Unsaved' },
  toggleWriting: 'Toggle writing suggestions',
  undoEditor: 'Undo editor change',
  newDocument: 'New document',
  connectChatGPT: 'Connect ChatGPT',
  finishSignIn: 'Finish in browser',
  documents: 'Documents',
  page: 'GT Page document',
  googleDocs: 'Google Docs',
  fileInfo: '{title} · {type}',
  documentActions: 'More actions for “{title}”',
  deleteBlank: 'Delete empty document',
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
  settings: 'Settings',
  toggleTheme: 'Toggle theme',
  dark: 'Dark mode',
  light: 'Light mode',
  restore: 'Restore default editor',
  dismiss: 'Dismiss',
} as const;

export const settings = {
  app: 'GT Page version',
  grader: 'gt-grader version',
} as const;

export const updates = {
  check: 'Check for updates',
  checking: 'Checking for updates',
  current: 'Up to date',
  version: 'GT Page {version}',
  download: 'Download update',
  downloading: 'Downloading {percent}%',
  restart: 'Restart to update',
  restarting: 'Restarting',
  retry: 'Retry update',
  hint: '{label} · {detail}',
  saveFirst: 'Save your edits first',
  commentFirst: 'Post or cancel your comment first',
  pushing: 'Waiting for GitHub',
} as const;

export const legal = {
  label: 'Legal',
  resources: 'Legal Resources',
  connections: 'GT Page connections',
  terms: { short: 'Terms', title: 'Terms of Service' },
  privacy: { short: 'Privacy', title: 'Privacy Policy' },
} as const;

export const downloads = {
  choose: 'Choose a version for your computer.',
  empty:
    'Desktop downloads aren’t available yet. You can use the web editor or build the app from source.',
  open: 'Open the web editor',
  build: 'Build from source',
  all: 'View all downloads',
  install: {
    macos: 'Install GT Page on macOS',
    windows: 'Install GT Page on Windows',
    linux: 'Install GT Page on Linux',
  },
  instructions: {
    macos:
      'Open the .dmg file and drag the GT Page icon into Applications. Eject the disk image, then open GT Page from Applications.',
    windows:
      'Run the .exe file, choose Install, then Finish. You can reopen GT Page from the Start menu.',
    deb: 'Open the .deb file in your software installer and choose Install. Start GT Page from the applications menu.',
    appImage:
      'Save the AppImage where you want to keep it. In its file properties, allow it to run as a program, then double-click it. You can add an applications menu shortcut on first launch.',
  },
  formats: {
    macos: 'Disk image (.dmg)',
    windows: 'x64 installer (.exe)',
    'linux-x64': 'x64 AppImage',
    'linux-arm64': 'ARM64 AppImage',
    'linux-x64-deb': 'x64 .deb',
    'linux-arm64-deb': 'ARM64 .deb',
  },
} as const;

export const shortcut = {
  title: 'Add GT Page to Applications?',
  detail:
    'Launch GT Page from your applications menu. Keep the AppImage in this folder to use the shortcut.',
  add: 'Add shortcut',
  adding: 'Adding shortcut',
  skip: 'Skip',
  failed:
    'The shortcut couldn’t be added. Try again or choose Skip to open GT Page directly.',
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

export const githubCommit = {
  title: 'Commit “{name}” to GitHub',
  review: 'Review changes for GitHub',
  checking: 'Checking the latest version on GitHub',
  account: 'Signed in as @{login}',
  message: 'Commit message',
  update: 'Update {name}',
  submit: 'Commit changes',
  submitting: 'Committing',
  done: 'Done',
  success: 'Changes committed',
  committed: '“{name}” was committed to the {branch} branch of {repo}.',
  viewCommit: 'View commit on GitHub',
  currentTitle: 'No changes to commit',
  noChanges: 'Your draft of “{name}” matches the file on GitHub.',
  previous:
    'This draft has no saved original. I reviewed the changes against the current file on GitHub.',
  changedTitle: '“{name}” changed on GitHub',
  changed:
    'Open the latest version to continue. Your edits will stay in a separate local copy.',
  latest: 'Open latest version',
  retry: 'Check again',
  diff: 'Changes to this file',
  fullText: 'Full file after commit',
} as const;

export const githubReviewErrors = {
  read: {
    whatHappened: 'GT Page couldn’t prepare this file for review.',
    fix: 'Check the file on GitHub and try again.',
  },
  write: {
    whatHappened: 'GT Page couldn’t confirm the commit.',
    reassurance: 'Your draft is still open.',
    fix: 'Check the latest version before committing again.',
  },
  copy: {
    whatHappened: 'GT Page couldn’t open the latest version.',
    fix: 'Check that there’s room for a local copy and try again.',
  },
} as const satisfies ErrorCatalog;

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
  settings: 'Google Docs Settings',
  setup: 'Google Docs setup guide',
  create: 'Create',
  creating: 'Creating',
  new: 'New Google Doc',
  rename: 'Rename Google Doc',
  renaming: 'Renaming',
  recent: 'Recent Google Docs',
  recentHelp:
    'Only documents you’ve opened or created with GT Page appear here.',
  noRecent:
    'No recent documents. Choose Open Google Doc in Google Docs Settings to open a file from Drive.',
  chooseRecent: 'Open',
  current: 'Current',
  created: 'Created in Drive',
  viewOnlyName: 'No permission',
  highlight: 'Highlight incoming edits',
  reconnect: 'Reconnect Google',
  disconnect: 'Disconnect Google Docs',
  close: 'Close',
  open: 'Open Google Doc',
  opening: 'Opening',
  discard: 'Discard edits',
  noEdits: 'No edits',
  discardTitle: 'Discard unsaved edits to “{title}”?',
  discardDetail:
    'This tab will go back to the version in Google Docs. You can’t undo this.',
  saved: 'Saved to Google',
  paused: 'Updates paused',
  viewing: 'Google Docs · View only',
  changed: 'Unsaved edits',
  saving: 'Saving',
  refresh: 'Refresh',
  localCopy: 'Make a local copy',
  copyHint:
    'Copy this tab with image descriptions and without comment threads.',
  copyTitle: '{title} (local copy)',
  tabs: 'Document tabs',
  comments: 'Comments',
  closeComments: 'Close comments',
  loadingComments: 'Loading comments',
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
  posting: 'Posting',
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

// The setup window shown after a successful sign-in.
export const connectionSetup = {
  on: 'Starts when you close this window.',
} as const;

export const pangramDialog = {
  setup:
    'Flags writing that reads as AI-generated. Sends each document you open to Pangram, then rechecks the text around your edits. Each check uses your API credits.',
  setupOff: 'Nothing is sent. Turn it on later in Pangram Settings.',
  connect: 'Connect Pangram',
  cancelLogin: 'Cancel Pangram sign-in',
  settings: 'Pangram Settings',
  document: 'This document',
  automatic: 'Check documents automatically',
  scope:
    'Sends each document you open to Pangram, then rechecks the text around your edits. Each check uses your API credits.',
  save: 'Save changes',
  disconnect: 'Disconnect Pangram',
  cancel: 'Cancel check',
  cancelHelp: 'Stops the current check. Editing can start another.',
  checking: 'Checking with Pangram',
} as const;

export const chatGPTAccount = {
  cancelLogin: 'Cancel ChatGPT sign-in',
  another: 'Use another account',
  setup:
    'Rewrites flagged sentences for you to accept or ignore. Sends flagged text and its context to OpenAI, using your ChatGPT plan.',
  setupOff: 'Nothing is sent. Turn it on later in ChatGPT Settings.',
  settings: 'ChatGPT Settings',
  automatic: 'Suggest fixes automatically',
  scope:
    'Sends flagged text and its context to OpenAI, using your ChatGPT plan. In long drafts, choose “Suggest fix” on a comment instead.',
  manage: 'Manage usage',
  model: 'Model',
  loading: 'Loading ChatGPT models',
  default: 'Automatic',
  resolved: 'Account default · {model}',
  automaticModel: 'Automatic · {model}',
  pinned: 'Saved model · {model}',
  unavailable: 'Saved model unavailable · {model}',
  cost: {
    astra: 'High cost',
    sol: 'Medium cost',
    terra: 'Low cost',
    luna: 'Lowest cost',
  },
  reload: 'Reload models',
  disconnect: 'Disconnect ChatGPT',
  save: 'Save changes',
} as const;

export const workspaceErrors = {
  updateCheck: {
    whatHappened: 'GT Page couldn’t check for updates.',
    fix: 'Check your connection and try again.',
  },
  updateDownload: {
    whatHappened: 'The update didn’t download.',
    fix: 'Check your connection and available storage, then try again.',
  },
  updateInstall: {
    whatHappened: 'GT Page couldn’t install this update.',
    wayOut: 'Retry the update or download the latest version from gt.page.',
  },
  disconnectGitHub: {
    whatHappened: 'GT Page couldn’t confirm the GitHub disconnect.',
    fix: 'Reload GT Page to end the connection.',
  },
  order: {
    whatHappened: 'GT Page couldn’t save the document order.',
    fix: 'Check local storage and reorder the documents again.',
  },
  folders: {
    whatHappened: 'The folder layout couldn’t be saved.',
    fix: 'Check local storage before organizing more files.',
  },
  starter: {
    whatHappened: 'The starter documents didn’t load.',
    fix: 'Refresh GT Page to load the library again.',
  },
  save: {
    whatHappened: 'GT Page couldn’t save this draft.',
    wayOut: 'Download a copy before closing GT Page.',
  },
  theme: {
    whatHappened: 'GT Page couldn’t save your theme.',
    reassurance: 'Your choice still applies until you close GT Page.',
    fix: 'Check local storage before choosing a theme again.',
  },
  rules: {
    whatHappened: 'GT Page couldn’t save your writing settings.',
    reassurance: 'They still apply until you close GT Page.',
    fix: 'Check local storage before changing your settings again.',
  },
  oldEditor: {
    whatHappened: 'Your saved editor uses an older document format.',
    reassurance: 'The default editor is active.',
    wayOut: 'Use the editor tools to inspect your saved code.',
  },
  import: {
    whatHappened: 'GT Page couldn’t import this file.',
    fix: 'Choose a Markdown, MDX, plain text or GT Page JSON file.',
  },
  copyGitHubCode: {
    whatHappened: 'The sign-in code wasn’t copied.',
    fix: 'Select the code and copy it manually.',
  },
  copyMdx: {
    whatHappened: 'The MDX wasn’t copied.',
    fix: 'Allow clipboard access for gt.page.',
    wayOut: 'You can also download the MDX file.',
  },
  download: {
    whatHappened: 'The document didn’t download.',
    fix: 'Check that GT Page can download files to this device.',
    wayOut: 'You can also choose Copy as MDX.',
  },
  link: {
    whatHappened: 'GT Page couldn’t open the linked document.',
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
  created: {
    whatHappened: 'GT Page couldn’t open the new document yet.',
    fix: 'Wait a moment and choose Open to try again.',
    wayOut: 'You can also find it in Google Drive.',
  },
  createUnconfirmed: {
    whatHappened: 'Google didn’t confirm whether it created this document.',
    fix: 'Check Google Drive for the file before trying again.',
  },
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

export const gitAccount = {
  connect: 'Connect GitHub',
  settings: 'GitHub Settings',
  disconnect: 'Disconnect GitHub',
  open: 'Open from GitHub',
  commit: 'Review and commit',
  connecting: 'Connecting to GitHub',
  loading: 'Loading repositories',
  verify: 'Enter this code on GitHub',
  copy: 'Copy GitHub sign-in code',
  copied: 'GitHub sign-in code copied',
  retry: 'Try again',
  browse: 'Browse files',
  files: 'Markdown files on {branch}',
  choose: 'Open file',
  noFiles: 'This branch has no Markdown or MDX files.',
  access: 'Choose repositories on GitHub',
  installHelp:
    'To see repositories here, install GT Page on GitHub or ask the repository owner for access.',
  refreshRepos: 'Refresh repositories',
  noRepos:
    'GitHub returned no repositories for this account. Check your repository access on GitHub.',
  repos: 'Repositories',
  private: 'Private',
  more: 'More repositories',
  back: 'Choose another repository',
  working: 'Opening',
  help: 'Choose a repository to set the branch and push schedule.',
  cancel: 'Cancel',
} as const;

export const githubPush = {
  summary: {
    one: 'Commit and push this file.',
    other: 'Push {count} files in one commit.',
  },
  create: 'This push creates the branch from {base}.',
  pull: 'This push updates pull request {repo}#{number} and may start CI checks.',
  published:
    'Pushing to the branch for pull request {repo}#{number} may start CI checks.',
  added: 'New file',
  empty: 'Empty file',
  add: 'Add {name}',
  update: 'Update {count} files with GT Page',
  submit: 'Push changes',
  submitting: 'Pushing',
  success: 'Changes pushed',
  synced: 'Already up to date',
  matches: 'These files already match GitHub. No new commit was needed.',
  currentTitle: 'No changes to push',
  current: 'You have no local edits to push to this branch.',
} as const;

export const gitSettings = {
  change: 'Change repository',
  switch:
    'When you switch branches, unpushed edits stay on this device with their original branch.',
  target: 'Target',
  new: 'New writing branch',
  existing: 'Existing branch',
  pull: 'Pull request',
  activePull: 'Current pull request #{number} · {title}',
  pullField: 'Pull request URL or number',
  manual:
    'GT Page keeps edits on this device until you make a manual push. Pushing may run GitHub checks.',
  branch: 'Branch name',
  create: 'Your first push creates this branch from {branch}.',
  push: 'Push changes',
  checks:
    'Each push includes your edited files on this branch and may run GitHub checks.',
  public:
    'This repository is public. Each push publishes your edits and may run GitHub checks.',
  intervals: {
    0: 'Manually',
    1: 'Every minute',
    5: 'Every 5 minutes',
    15: 'Every 15 minutes',
  },
  save: 'Save settings',
  saving: 'Saving',
  browse: 'Browse branches',
  loading: 'Loading',
  more: 'More branches',
  loaded: 'All branches loaded',
  default: 'Default',
  current: 'Current',
  use: 'Use branch',
  empty: 'This repository has no branches.',
} as const;

export const gitSync = {
  loadFailed: 'The repository view didn’t load.',
  lookup: 'Enter repository or PR URL',
  repoField: 'Repository or pull request',
  repoHint:
    'Enter owner/repository or paste a GitHub URL. Pull requests open with manual pushes.',
  continue: 'Continue',
  resume: 'Use this target',
  resumeHelp:
    'Switch back to the target for this file. Pushes will be manual until you change the schedule in Repository settings.',
  prHelp:
    'This file belongs to a pull request. Switching back keeps pushes manual.',
  repoPlaceholder: 'owner/repository',
  chooseRepo: 'Choose repository',
  settings: 'Repository settings',
  new: 'New GitHub file',
  copy: 'Save a copy to GitHub',
  create: 'Create file',
  path: 'File path',
  placeholder: 'notes/chapter.md',
  loading: 'Loading Markdown files',
  checking: 'Checking',
  automatic: 'Auto-push · {interval}',
  last: 'Pushed at {time}',
  manual: 'Manual push only',
  pull: 'Pull request #{number}',
  changedFiles: 'Markdown files changed in {repo}#{number}',
  noChanges: 'This pull request has no changed Markdown or MDX files.',
  scheduled: 'Waiting to push',
  manualHelp: 'Edits stay on this device until you review and push them.',
  review: 'Review and push',
  working: 'Pushing changes',
  preparing: 'Preparing changes',
  autoMessage: 'Save writing from GT Page',
  refresh: 'Refresh from GitHub',
  refreshDetail:
    'GT Page will keep your current draft as a separate local copy and load the latest version from GitHub.',
  refreshAction: 'Keep copy and refresh',
  inactive: 'Switch back to this file’s target to push changes.',
  pending: 'Changes waiting to push',
  local: 'Saved locally',
  synced: 'Saved to GitHub',
  paused: 'Push failed · Saved locally',
  other: 'Switch GitHub target',
  status: 'GitHub push status',
} as const;

export const gitPull = {
  create: 'Create pull request',
  publish: 'Push and create',
  creating: 'Creating',
  title: 'Pull request title',
  description: 'Description (optional)',
  draft: 'Create as draft',
  from: 'From {branch}',
  into: 'Into {branch}',
  checks: 'GitHub may run CI checks even for drafts.',
  public: 'These changes will be public.',
  previous: 'The pull request includes earlier commits on this branch.',
  compare: 'Review committed changes on GitHub',
  update: 'Update {repo}',
  files: {
    one: '1 file in this commit',
    other: '{count} files in this commit',
  },
  empty: 'Edit a file before creating a pull request.',
  saved: 'Your changes are on GitHub. Retrying won’t push them again. {reason}',
} as const;

export const gitTree = {
  label: 'Repository files',
  search: 'Search files',
  empty: 'No matching files',
  dirty: 'Unpushed changes',
  loading: 'Opening file',
} as const;

export const gitProject = {
  import: 'Import repository',
  intro:
    'Browse every Markdown and MDX file by folder. Edits stay local until you push to a separate branch.',
  workspace: 'Open workspace',
  back: 'Back to Library',
  switch: 'Switch repository',
  fresh: 'New workspace',
  freshHelp:
    'Start a separate branch from {base}. Your existing drafts stay in the Library.',
  target: 'Based on {base}',
  refresh: 'Refresh file list',
  loading: 'Loading repository',
  files: { one: '{count} file', other: '{count} files' },
  changed: { one: '{count} change', other: '{count} changes' },
  publish: 'Create pull request',
  view: 'View pull request #{number}',
  resume: 'Resume workspace',
} as const;
