import type { ErrorCatalog } from '../editor/locale.ts';

export const previewFrame = { title: 'Custom editor' } as const;

export const changeErrors = {
  clipboard: {
    whatHappened: 'The clipboard is unavailable.',
    wayOut: 'Download the code instead.',
  },
  unreadable: {
    whatHappened: 'gt.page couldn’t read the changes.',
    fix: 'Import the changes as a JSON file.',
  },
  tooLarge: {
    whatHappened: 'The changes file exceeds 512 KB.',
    fix: 'Split the edits into smaller files.',
  },
  unchanged: {
    whatHappened: 'These edits leave the code unchanged.',
    fix: 'Check that the replacement text differs from the original.',
  },
  invalidJSON: {
    whatHappened: 'The changes aren’t valid JSON.',
    fix: 'Copy just the JSON changes from your AI.',
    wayOut: 'You can also import its changes.json file.',
  },
  invalidCount: {
    whatHappened: 'The changes file needs 1 to 64 edits.',
    fix: 'Add the missing edits or split them into smaller batches.',
  },
  invalidEdit: {
    whatHappened: 'gt.page couldn’t read an edit.',
    fix: 'Check the filename and the “before” and “after” text.',
  },
  missingFile: {
    whatHappened: 'The editor has no source file named {file}.',
    fix: 'Check the filename or leave “before” empty to create the file.',
  },
  unmatched: {
    whatHappened: 'Could not match the edit in {file} exactly once.',
    fix: 'Share the latest code and try again.',
  },
} as const satisfies ErrorCatalog;

export const compilerErrors = {
  load: {
    whatHappened: 'The editor couldn’t load {path}.',
    fix: 'Check your connection and reopen the preview.',
  },
  missingEntry: {
    whatHappened: 'The editor has no Page.tsx entry point.',
    fix: 'Restore Page.tsx and export the Page component by default.',
  },
  missingExport: {
    whatHappened: 'Page.tsx has no default export.',
    fix: 'Export the Page component by default.',
  },
  unavailablePackage: {
    whatHappened: '{file} imports {name}, which is unavailable in the preview.',
    fix: 'Use a package already bundled with the editor.',
  },
  missingModule: {
    whatHappened: '{file} imports {name}, which the preview couldn’t find.',
    fix: 'Check the import path or add the missing file.',
  },
  syntax: {
    whatHappened: 'The editor code has a syntax error (“{diagnostic}”).',
    fix: 'Correct the code and preview the changes again.',
  },
  compile: {
    whatHappened: 'gt.page couldn’t compile the editor.',
    fix: 'Check the editor code and preview a smaller change.',
  },
} as const satisfies ErrorCatalog;

export const previewErrors = {
  load: {
    whatHappened: 'The custom editor stopped working.',
    fix: 'Discard the preview or restore the default editor.',
  },
  invalidTitle: {
    whatHappened: 'The custom editor sent a title that isn’t text.',
    fix: 'Ask ChatGPT to fix how the editor sends titles.',
  },
  invalidDocument: {
    whatHappened: 'The custom editor sent an unsupported document.',
    fix: 'Ask ChatGPT to keep the original document format.',
  },
  emptyEdit: {
    whatHappened: 'The custom editor sent an empty update.',
    fix: 'Ask ChatGPT to include the title or document content in each update.',
  },
  invalidSettings: {
    whatHappened: 'The custom editor sent unsupported writing settings.',
    fix: 'Ask ChatGPT to keep the original settings format.',
  },
  invalidMessage: {
    whatHappened: 'gt.page couldn’t apply the custom editor’s update.',
    fix: 'Discard the preview or restore the default editor.',
  },
} as const satisfies ErrorCatalog;

export const ruleErrors = {
  syntax: {
    whatHappened: 'gt.page couldn’t load the detector.',
    fix: 'Write a valid TypeScript function named detect.',
  },
  failed: {
    whatHappened: 'The rule stopped while checking the text.',
    fix: 'Check that detect returns or yields a series of matches.',
  },
  range: {
    whatHappened: 'The rule returned an unsupported text range.',
    fix: 'Use whole-character spans with integer UTF-16 offsets inside a single paragraph.',
  },
  limit: {
    whatHappened: 'The rule exceeded the time, memory or match limit.',
    fix: 'Simplify the detector and return fewer matches.',
  },
  unavailable: {
    whatHappened: 'gt.page couldn’t start the rule sandbox.',
    fix: 'Reload gt.page and test the rule again.',
  },
  input: {
    whatHappened: 'The rule or text exceeds the size limit.',
    fix: 'Shorten the detector or test it on a smaller sample.',
  },
} as const satisfies ErrorCatalog;

export const ruleStorageErrors = {
  invalid: {
    whatHappened: 'gt.page couldn’t read the writing rule.',
    fix: 'Supply a rule object with an ID, name, description, color and source.',
  },
  id: {
    whatHappened: 'The rule ID is missing or has the wrong format.',
    fix: 'Use 1–48 lowercase letters, digits or hyphens, starting with a letter.',
  },
  name: {
    whatHappened: 'The rule name is missing or too long.',
    fix: 'Give the rule a name of up to {limit} characters.',
  },
  description: {
    whatHappened: 'The rule description is missing or too long.',
    fix: 'Describe the rule in up to {limit} characters.',
  },
  color: {
    whatHappened: 'The rule needs a six-digit highlight color.',
    fix: 'Use a six-digit hex color such as #8055cc.',
  },
  source: {
    whatHappened: 'The rule’s code is missing or too long.',
    fix: 'Provide rule code of up to {limit} characters.',
  },
  changed: {
    whatHappened: 'This rule changed in another tab.',
    fix: 'Reload gt.page before editing the rule again.',
  },
  limit: {
    whatHappened: 'This browser supports up to {limit} custom rules.',
    fix: 'Remove an unused rule before adding another.',
  },
  access: {
    whatHappened: 'gt.page couldn’t access custom rules.',
    fix: 'Check that your browser allows site storage for gt.page.',
  },
  quota: {
    whatHappened: 'gt.page couldn’t save the rule.',
    why: 'Browser storage is full.',
    fix: 'Free up space and save the rule again.',
  },
} as const satisfies ErrorCatalog;

export const toolErrors = {
  start: {
    whatHappened: 'gt.page couldn’t start the editor tools.',
    fix: 'Reload gt.page and reconnect ChatGPT from the Library.',
  },
  file: {
    whatHappened: 'This file isn’t in the editor source.',
    fix: 'Choose a file listed by get_editor_state.',
  },
  position: {
    whatHappened: 'The line or offset doesn’t match a source position.',
    fix: 'Start at line 1 with offset 0 or use the previous page’s nextLine and offset.',
  },
  stopped: {
    whatHappened: 'The gt.page tool request was canceled.',
    fix: 'Check the current editor or rule state before sending another request.',
  },
  unavailable: {
    whatHappened: 'The editor tools are unavailable in this tab.',
    fix: 'Open gt.page without safe mode and reconnect ChatGPT.',
  },
  arguments: {
    whatHappened: 'The tool couldn’t read the arguments.',
    fix: 'Supply a JSON object matching the tool’s input schema.',
  },
  compiling: {
    whatHappened: 'A preview is compiling.',
    fix: 'Wait for it to finish before making another change.',
  },
  busy: {
    whatHappened: 'Another action is in progress in gt.page.',
    fix: 'Finish that action before making another change.',
  },
  save: {
    whatHappened: 'This preview isn’t ready to save.',
    fix: 'Check get_editor_state for a working preview and use its current ID.',
  },
  undo: {
    whatHappened: 'gt.page can’t undo this revision.',
    fix: 'Discard any preview and check get_editor_state for a saved revision with undo available.',
  },
  unknown: {
    whatHappened: 'gt.page doesn’t recognize this tool.',
    fix: 'Choose a tool from the current gt.page tool list.',
  },
  canceled: {
    whatHappened: 'gt.page canceled the editor preview.',
    reassurance: 'The proposed changes weren’t saved.',
    fix: 'Check get_editor_state before starting a new preview.',
  },
  access: {
    whatHappened: 'gt.page couldn’t load or update the editor.',
    fix: 'Check browser storage and reload if another tab changed the editor.',
  },
} as const satisfies ErrorCatalog;

export const ruleToolErrors = {
  unknown: {
    whatHappened: 'No rule matches this ID.',
    fix: 'Use list_rules to find a saved or pending rule.',
  },
  stale: {
    whatHappened: 'The rule preview changed or is no longer open.',
    fix: 'Use list_rules to check the current preview ID.',
  },
  delete: {
    whatHappened: 'gt.page couldn’t delete the rule.',
    fix: 'Discard any preview and supply a saved rule ID from list_rules.',
  },
  sample: {
    whatHappened: 'The sample is empty or too long.',
    fix: 'Supply a sample of up to {limit} characters.',
  },
  pending: {
    whatHappened: 'Another rule has an open preview.',
    fix: 'Save or discard that preview before changing a different rule.',
  },
  duplicate: {
    whatHappened: 'A saved rule already uses this ID.',
    fix: 'Choose a new ID or use update_rule to change the existing rule.',
  },
  canceled: {
    whatHappened: 'gt.page canceled the rule preview.',
    reassurance: 'The proposed changes weren’t saved.',
    fix: 'Check list_rules before starting a new preview.',
  },
} as const satisfies ErrorCatalog;

export const revisionErrors = {
  save: {
    whatHappened: 'The change to your custom editor couldn’t be saved.',
    fix: 'Check available browser storage and try saving again.',
  },
  invalid: {
    whatHappened: 'gt.page couldn’t read the saved editor.',
    wayOut: 'Open gt.page with ?safe to use the default editor.',
  },
  changed: {
    whatHappened: 'The editor changed in another tab.',
    fix: 'Reload gt.page before changing the editor again.',
  },
  undo: {
    whatHappened: 'This tab has no matching editor version to restore.',
    wayOut: 'Return to the tab where you saved the editor to undo that change.',
  },
} as const satisfies ErrorCatalog;

export const desktopErrors = {
  site: {
    whatHappened: 'ChatGPT can’t open this site at this address.',
    fix: 'Use HTTPS or open gt.page on localhost.',
  },
  loopback: {
    whatHappened: 'ChatGPT pairing requires a local gt.page server.',
    fix: 'Open gt.page at 127.0.0.1 or localhost over HTTP.',
  },
  pairing: {
    whatHappened: 'ChatGPT couldn’t connect to gt.page.',
    fix: 'Start a new connection from the gt.page Library.',
  },
  closed: {
    whatHappened: 'The gt.page connection closed.',
    fix: 'Reconnect ChatGPT from the gt.page Library.',
  },
} as const satisfies ErrorCatalog;

export const editErrors = {
  missingPage: {
    whatHappened: 'The editor source is missing Page.tsx.',
    fix: 'Include Page.tsx with a default export.',
  },
  source: {
    whatHappened: 'gt.page can’t read one of the editor files.',
    fix: 'Check that Page.tsx has content and use relative .ts, .tsx or .css paths.',
  },
  size: {
    whatHappened: 'The editor source is too large.',
    fix: 'Keep the source within 128 files and 512 KB in total.',
  },
  model: {
    whatHappened: 'The edit request needs a valid model ID.',
    fix: 'Choose a model from the provider’s list.',
  },
  prompt: {
    whatHappened: 'The edit request is empty or too long.',
    fix: 'Describe your change in up to 16,000 characters.',
  },
  diagnostic: {
    whatHappened: 'gt.page can’t include this compiler message in the request.',
    fix: 'Send up to 1,000 characters of compiler output.',
    wayOut: 'You can also leave out the compiler message.',
  },
  history: {
    whatHappened: 'gt.page can’t read the chat history.',
    fix: 'Start a new chat with up to 32 messages.',
  },
  longHistory: {
    whatHappened: 'The chat history exceeds 64 KB.',
    fix: 'Start a new chat with a summary of the changes you want.',
  },
  answer: {
    whatHappened: 'gt.page can’t read the proposed changes.',
    reassurance: 'Your editor is unchanged.',
    fix: 'Ask for one small change at a time.',
  },
  edit: {
    whatHappened:
      'The proposed edit is missing a valid file path or replacement text.',
    fix: 'Ask for the full contents of each changed file and its relative path.',
  },
  replacement: {
    whatHappened: 'The edit doesn’t specify existing text to replace.',
    fix: 'Use the current file and quote the exact text to replace.',
  },
  ambiguous: {
    whatHappened: 'An edit didn’t match exactly one place in the file.',
    reassurance: 'None of the edits were applied.',
    fix: 'Choose a unique passage from the latest source.',
  },
} as const satisfies ErrorCatalog;

export const providerErrors = {
  endpoint: {
    whatHappened: 'gt.page can’t use this API address.',
    fix: 'Enter an HTTPS API base URL without credentials, a query or a fragment.',
    wayOut: 'For a local server, you can use HTTP on localhost.',
  },
  json: {
    whatHappened: 'The model returned invalid JSON.',
    fix: 'Choose another model or request a smaller change.',
  },
  empty: {
    whatHappened: 'The provider sent an empty response.',
    fix: 'Check the model ID and resend your request.',
  },
  size: {
    whatHappened: 'The provider’s response is too large.',
    fix: 'Ask for a smaller change so the reply fits within 2 MB.',
  },
  incomplete: {
    whatHappened: 'The model didn’t finish a text reply.',
    fix: 'Try a smaller change or another model.',
  },
  key: {
    whatHappened: 'The provider API key contains unsupported characters.',
    fix: 'Copy the key again without spaces or line breaks.',
  },
  model: {
    whatHappened: 'No model is selected.',
    fix: 'Enter the model ID from your provider.',
  },
  denied: {
    whatHappened: 'The provider denied access to the model.',
    fix: 'Check your API key and model access.',
  },
  limit: {
    whatHappened: 'The provider reached a usage limit.',
    fix: 'Check when the limit resets before sending another request.',
  },
  declined: {
    whatHappened: 'The provider declined the request.',
    fix: 'Check the API base URL, model ID and context limit.',
  },
  connection: {
    whatHappened: 'gt.page couldn’t reach the provider.',
    fix: 'Check the URL and whether the provider allows browser requests from gt.page.',
  },
} as const satisfies ErrorCatalog;

export const chatAuthErrors = {
  configuration: {
    whatHappened: 'gt.page couldn’t start ChatGPT sign-in.',
    fix: 'Check the local server’s sign-in settings and callback address.',
  },
  verification: {
    whatHappened: 'gt.page couldn’t verify the ChatGPT sign-in.',
    fix: 'Return to gt.page and start a new sign-in.',
  },
  declined: {
    whatHappened: 'ChatGPT access was declined.',
    wayOut: 'To connect later, start a new sign-in from gt.page.',
  },
  interrupted: {
    whatHappened: 'ChatGPT sign-in didn’t finish.',
    fix: 'Return to gt.page and sign in again.',
  },
  registration: {
    whatHappened: 'gt.page couldn’t confirm the ChatGPT app registration.',
    fix: 'Restart sign-in from the original gt.page tab.',
  },
  renew: {
    whatHappened: 'gt.page couldn’t renew your ChatGPT session.',
    fix: 'Sign in to ChatGPT again.',
  },
  exchange: {
    whatHappened: 'ChatGPT didn’t accept the request for a sign-in token.',
    fix: 'Start a new sign-in from gt.page.',
  },
  token: {
    whatHappened: 'gt.page couldn’t read the sign-in token from ChatGPT.',
    fix: 'Sign in to ChatGPT again from gt.page.',
  },
  plan: {
    whatHappened: 'ChatGPT plan access wasn’t granted.',
    fix: 'Sign in with an account that allows this access.',
  },
  identity: {
    whatHappened: 'gt.page couldn’t verify your ChatGPT identity.',
    fix: 'Sign in again with the account you selected.',
  },
  expired: {
    whatHappened: 'This ChatGPT sign-in link has expired.',
    fix: 'Return to gt.page and start a new sign-in.',
  },
  pending: {
    whatHappened: 'ChatGPT sign-in is already in progress.',
    fix: 'Finish signing in before starting another request.',
  },
  account: {
    whatHappened: 'The selected ChatGPT account isn’t available.',
    fix: 'Choose a listed account or sign in with another one.',
  },
  changed: {
    whatHappened: 'The active ChatGPT account changed.',
    fix: 'Reopen the editor tools to check which account is active.',
  },
  disconnected: {
    whatHappened: 'gt.page isn’t connected to a ChatGPT account.',
    fix: 'Sign in to ChatGPT to continue.',
  },
  revoke: {
    whatHappened: 'gt.page couldn’t confirm that ChatGPT revoked access.',
    reassurance: 'You’re signed out in this browser.',
    fix: 'Check the connection in ChatGPT settings.',
  },
} as const satisfies ErrorCatalog;

export const chatErrors = {
  local: {
    whatHappened: 'ChatGPT sign-in needs the local gt.page server.',
    fix: 'Open the local app at 127.0.0.1 and sign in there.',
  },
  session: {
    whatHappened: 'gt.page couldn’t find an active editing session.',
    fix: 'Reopen the editor tools in gt.page to start a new session.',
  },
  request: {
    whatHappened: 'gt.page couldn’t read the ChatGPT request.',
    fix: 'Send a JSON object up to 1.5 MB from the local app.',
  },
  action: {
    whatHappened: 'gt.page doesn’t recognize this ChatGPT action.',
    fix: 'Start the action from the latest version of gt.page.',
  },
  pending: {
    whatHappened: 'A ChatGPT request is already in progress.',
    fix: 'Wait for it to finish or cancel it first.',
  },
  stopped: {
    whatHappened: 'The ChatGPT request stopped before it finished.',
    fix: 'Check your connection and resend the request.',
  },
  failed: {
    whatHappened: 'ChatGPT couldn’t complete this request.',
    fix: 'Reconnect to ChatGPT and resend the request.',
  },
  response: {
    whatHappened: 'gt.page couldn’t read the reply from ChatGPT.',
    fix: 'Ask for a smaller change or select another model.',
  },
  limit: {
    whatHappened: 'You’ve reached the ChatGPT usage limit.',
    fix: 'Check https://chatgpt.com/settings/usage to see when you can send another request.',
  },
  busy: {
    whatHappened: 'ChatGPT is temporarily unavailable.',
    fix: 'Wait a few minutes before sending another request.',
  },
  denied: {
    whatHappened:
      'Your ChatGPT account or workspace doesn’t allow this request.',
    fix: 'Check access with your workspace admin or switch accounts.',
  },
  unsupported: {
    whatHappened: 'ChatGPT couldn’t process this request.',
    fix: 'Try another model or a shorter request.',
  },
  size: {
    whatHappened: 'The ChatGPT response is too large.',
    fix: 'Ask for a smaller change.',
  },
  connection: {
    whatHappened: 'gt.page couldn’t reach ChatGPT.',
    fix: 'Check your connection and resend the request.',
  },
  models: {
    whatHappened: 'gt.page couldn’t load the list of ChatGPT models.',
    fix: 'Reconnect to ChatGPT to refresh the list.',
  },
  interrupted: {
    whatHappened: 'ChatGPT stopped before the reply was complete.',
    reassurance: 'No edits were applied.',
    fix: 'Ask for a smaller change.',
  },
  refused: {
    whatHappened: 'ChatGPT declined this request.',
    fix: 'Review the request and describe the change differently.',
  },
  model: {
    whatHappened: 'gt.page doesn’t recognize this ChatGPT model ID.',
    fix: 'Choose a model from the ChatGPT model list.',
  },
} as const satisfies ErrorCatalog;

export const bridgeErrors = {
  closed: {
    whatHappened: 'The connection to gt.page closed.',
    fix: 'Reconnect from the gt.page Library.',
  },
  polling: {
    whatHappened: 'This tab is already waiting for a tool call.',
    fix: 'Wait for the current poll to finish.',
  },
  stopped: {
    whatHappened: 'The connection request stopped early.',
    fix: 'Check that the original gt.page tab is open and reconnect.',
  },
  expired: {
    whatHappened: 'This gt.page connection has expired.',
    fix: 'Reconnect from the gt.page Library.',
  },
  local: {
    whatHappened: 'Editor tools need a connection from the local gt.page app.',
    fix: 'Open the app at 127.0.0.1 or localhost and connect there.',
  },
  request: {
    whatHappened: 'gt.page couldn’t read the connection request.',
    fix: 'Send a JSON object up to 1.5 MB from the local app.',
  },
  pairing: {
    whatHappened: 'This desktop pairing link can’t be used.',
    fix: 'Choose Connect ChatGPT in the gt.page Library to get a new link.',
  },
  exhausted: {
    whatHappened: 'The local server reached its pairing limit.',
    fix: 'Restart the server before pairing again.',
  },
  connections: {
    whatHappened: 'All 16 local connections are in use.',
    fix: 'Disconnect an existing tab before connecting another one.',
  },
  action: {
    whatHappened: 'gt.page doesn’t recognize this connection action.',
    fix: 'Reconnect from the latest version of gt.page.',
  },
  stale: {
    whatHappened: 'No pending tool call matches this result.',
    fix: 'Check the current call ID before sending a result.',
  },
  result: {
    whatHappened: 'gt.page couldn’t read the tool result.',
    fix: 'Send the result as a JSON object.',
  },
  unauthorized: {
    whatHappened: 'This session doesn’t have access to the editor tools.',
    fix: 'Connect from the gt.page Library.',
  },
  cancelled: {
    whatHappened: 'The tool call was canceled.',
    fix: 'Check the editor state before repeating the call.',
  },
  pending: {
    whatHappened: 'This request is already in progress.',
    fix: 'Wait for the original result.',
  },
  queue: {
    whatHappened: 'Eight tool calls are already pending.',
    fix: 'Wait for an earlier call to finish before sending another.',
  },
  timeout: {
    whatHappened: 'The gt.page tab didn’t respond in time.',
    fix: 'Check the original tab and the editor state before repeating the call.',
  },
  failed: {
    whatHappened: 'gt.page couldn’t complete the tool call.',
    fix: 'Check the editor state and connection before repeating the call.',
  },
} as const satisfies ErrorCatalog;
