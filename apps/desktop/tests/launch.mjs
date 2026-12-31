import assert from 'node:assert/strict';
import { realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { _electron } from 'playwright-core';

// Use the same isolated, hidden launch for smoke tests and timed trials.
export function desktopLauncher(
  executable,
  app = resolve(import.meta.dirname, '..')
) {
  const executablePath =
    executable || createRequire(import.meta.url)('electron');
  return (profile) =>
    _electron.launch({
      executablePath,
      env: { ...process.env, GT_PAGE_AUTOMATION: '1' },
      args: ['--user-data-dir=' + profile, ...(executable ? [] : [app])],
    });
}

export async function verifyBackground(app, profile) {
  const { data, version, hidden } = await app.evaluate(
    ({ app, BrowserWindow }) => ({
      data: app.getPath('userData'),
      version: process.versions.electron,
      hidden:
        !app.dock?.isVisible() &&
        BrowserWindow.getAllWindows().every(
          (win) =>
            !win.isVisible() &&
            !win.isFocused() &&
            (process.platform === 'linux' || !win.isFocusable())
        ),
    })
  );
  assert.ok(hidden, 'Automated runs must stay hidden and cannot take focus');
  assert.equal(
    await realpath(data),
    await realpath(profile),
    'Expected an isolated profile'
  );
  return version;
}
