import { GoogleClient, GoogleError } from './googleClient.ts';
import {
  sealResult,
  type GoogleTask,
  type GoogleResult,
} from './googleAuthorization.ts';
import { companionOrigin, returnPath } from './platform.ts';
import { googleErrors } from './errors.ts';
import {
  connectionPages,
  googleBrowser as messages,
  integrationMessages,
} from './messages.en-US.ts';
import {
  connectionContent,
  connectionResult,
  connectionTitle,
  followSystemTheme,
  returnForm,
  type ConnectionState,
} from '../workspace/connectionPage.ts';
import '../editor/page.css';

document.querySelector('.connection-page')!.innerHTML =
  connectionContent('google');
const header = document.querySelector<HTMLElement>('.connection-heading')!;
const heading = document.querySelector('h1')!;
const status = document.querySelector('[role="status"]')!;
const actions = document.querySelector('.connection-actions')!;

// The app opened this tab, so browsers usually let it close itself. The
// ChatGPT and Pangram tabs have visited other pages and have to stay open.
actions.addEventListener('submit', (event) => {
  event.preventDefault();
  void fetch(returnPath, { method: 'POST' })
    .catch(() => {})
    .then(() => window.close());
});

function show(state: ConnectionState, title: string, message: string) {
  document.title = connectionTitle(title);
  header.dataset.state = state;
  heading.textContent = title;
  status.classList.toggle('loading-shimmer', state === 'pending');
  status.textContent = message;
  if (message === connectionPages.returnToApp) actions.innerHTML = returnForm;
}

function showSignIn(connected: boolean) {
  const { state, title, message } = connectionResult('google', connected);
  show(state, title, message);
}

function showResult(task: GoogleTask, result?: GoogleResult) {
  if (result?.failure)
    return show(
      'stopped',
      task.session ? messages.failed : connectionPages.google.stopped,
      googleErrors[result.failure]
    );
  // Dismissing Picker leaves the Google session active.
  if (task.pick && (task.session || result?.session))
    return show(
      result?.id ? 'connected' : 'cancelled',
      result?.id ? messages.selected : messages.skipped,
      connectionPages.returnToApp
    );
  if (!result?.session)
    return show('cancelled', messages.cancelled, connectionPages.returnToApp);
  showSignIn(true);
}

function button(text: string, click: () => void) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = text;
  element.addEventListener('click', click);
  actions.append(element);
  return element;
}

async function post(path: string, data: object) {
  const response = await fetch('/google/' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
    keepalive: true,
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
  });
  if (!response.ok) throw new GoogleError('browser');
  return response;
}

async function connect() {
  const claim = location.hash.slice(1);
  history.replaceState(null, '', location.pathname);
  show('pending', messages.title, integrationMessages.connectingGoogle);
  if (
    window.top !== window.self ||
    location.origin !== companionOrigin ||
    !/^[a-f0-9]{64}$/.test(claim)
  )
    throw new GoogleError('browser');
  const response = await post('claim', { claim });
  const { key, task }: { key: JsonWebKey; task: GoogleTask } =
    await response.json();

  const cancelled = await sealResult(key, {});
  const controller = new AbortController();
  const { signal } = controller;
  async function finish(result?: GoogleResult) {
    if (signal.aborted) return;
    controller.abort();
    actions.replaceChildren();
    try {
      await post('finish', result ? await sealResult(key, result) : cancelled);
      showResult(task, result);
    } catch {
      showSignIn(false);
    }
  }
  const cancel = () => void finish();
  window.addEventListener('pagehide', cancel, { signal });
  button(messages.cancel, cancel);

  async function run() {
    actions.querySelector('.dark-button')?.remove();
    show(
      'pending',
      task.session ? messages.pick : messages.title,
      integrationMessages.openingGoogle
    );
    try {
      await finish(await GoogleClient.authorizeBrowser(task, signal));
    } catch (error) {
      if (signal.aborted) return;
      const code = error instanceof GoogleError && error.code;
      // A browser may require a gesture in this tab, even though the writer
      // just clicked Connect in the editor. Only ask after a blocked popup.
      if (code === 'popup') {
        show('ready', messages.title, messages.help);
        const signIn = button(messages.signIn, () => void run());
        signIn.className = 'dark-button';
        signIn.focus();
        return;
      }
      await finish({
        failure:
          code === 'auth' || code === 'file' || code === 'expired'
            ? code
            : 'load',
      });
    }
  }
  await run();
}

followSystemTheme();
void connect().catch(() => showSignIn(false));
