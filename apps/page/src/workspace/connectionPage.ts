import { formatMessage } from '../editor/locale.ts';
import { connectionPages as text } from '../library/messages.en-US.ts';
import { returnPath } from '../library/platform.ts';
import { connectionMarks, type ConnectionProvider } from './brandPaths.ts';
import { workspace } from './messages.en-US.ts';

export type ConnectionState =
  | 'ready'
  | 'pending'
  | 'connected'
  | 'cancelled'
  | 'stopped';

export function connectionResult(
  provider: ConnectionProvider,
  connected: boolean
) {
  const state = connected ? 'connected' : 'stopped';
  return {
    state,
    title: text[provider][state],
    message: connected ? text.returnToApp : text.retryInApp,
  } as const;
}

export function connectionTitle(title: string) {
  return formatMessage(workspace.pageTitle, { title });
}

// These browser tabs don't share the desktop editor's saved theme.
export function followSystemTheme() {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  function apply() {
    document.documentElement.dataset.theme = dark.matches ? 'dark' : 'light';
  }
  apply();
  dark.addEventListener('change', apply);
}

export function escapeText(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('"', '&quot;');
}

// Heroicons arrow-top-right-on-square, for leaving this tab for the app.
const leave =
  'M6.22 8.72a.75.75 0 0 0 1.06 1.06l5.22-5.22v1.69a.75.75 0 0 0 1.5 0v-3.5a.75.75 0 0 0-.75-.75h-3.5a.75.75 0 0 0 0 1.5h1.69L6.22 8.72Z M3.5 6.75c0-.69.56-1.25 1.25-1.25H7A.75.75 0 0 0 7 4H4.75A2.75 2.75 0 0 0 2 6.75v4.5A2.75 2.75 0 0 0 4.75 14h4.5A2.75 2.75 0 0 0 12 11.25V9a.75.75 0 0 0-1.5 0v2.25c0 .69-.56 1.25-1.25 1.25h-4.5c-.69 0-1.25-.56-1.25-1.25v-4.5Z';

// A plain form needs no script. The app answers 204, so the tab stays put.
export const returnForm = `<form method="post" action="${returnPath}"><button type="submit" class="dark-button">${escapeText(text.returnButton)}<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="${leave}"/></svg></button></form>`;

// Heroicons solid (MIT, Tailwind Labs), as in the gt CLI callback.
// Keep this document independent of React in the desktop main process.
const check =
  'M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12Zm13.36-1.814a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z';
const cross =
  'M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25Zm-1.72 6.97a.75.75 0 1 0-1.06 1.06L10.94 12l-1.72 1.72a.75.75 0 1 0 1.06 1.06L12 13.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L13.06 12l1.72-1.72a.75.75 0 1 0-1.06-1.06L12 10.94l-1.72-1.72Z';
const info =
  'M15 8A7 7 0 1 1 1 8a7 7 0 0 1 14 0ZM9 5a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM6.75 8a.75.75 0 0 0 0 1.5h.75v1.75a.75.75 0 0 0 1.5 0v-2.5A.75.75 0 0 0 8.25 8h-1.5Z';

// One layout for the static callbacks and the interactive Google tab.
// Only the local marks and fixed strings below become markup.
export function connectionContent(
  provider: ConnectionProvider,
  result?: ReturnType<typeof connectionResult>
) {
  const { viewBox, paths } = connectionMarks[provider];
  const mark = paths
    .map(({ fill, d }) => `<path fill="${fill}" d="${d}"/>`)
    .join('');
  const copyright = formatMessage(text.copyright, {
    year: String(new Date().getFullYear()),
  });
  return `<div class="connection-column">
    <div class="connection-marks" aria-hidden="true">
      <svg class="${provider}" viewBox="${viewBox}">${mark}</svg>
      <span></span>
      <img src="/gt-logo.svg" alt="">
    </div>
    <div class="connection-heading" data-state="${result?.state ?? 'pending'}">
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd">
        <path class="check" d="${check}"/><path class="cross" d="${cross}"/>
      </svg>
      <h1>${escapeText(result?.title ?? '')}</h1>
    </div>
    <p role="status">${escapeText(result?.message ?? '')}</p>
    <div class="connection-actions">${result?.state === 'connected' ? returnForm : ''}</div>
    <footer>${escapeText(copyright)}</footer>
  </div>
  <canvas class="connection-picture" aria-hidden="true"></canvas>
  <details class="picture-credit">
    <summary aria-label="${escapeText(text.aboutPicture)}">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" fill-rule="evenodd"><path d="${info}"/></svg>
    </summary>
    <strong>${escapeText(text.picture)}</strong>
    <span>${escapeText(text.description)}</span>
    <small><a href="https://commons.wikimedia.org/wiki/File:Rosetta_Stone.JPG" target="_blank" rel="noreferrer">© Hans Hillewaert</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a><br>${escapeText(text.adaptation)}</small>
  </details>`;
}
