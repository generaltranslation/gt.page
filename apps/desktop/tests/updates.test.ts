import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { UpdateInfo } from 'electron-updater';
import type { UpdateState } from '../../page/src/workspace/desktopUpdates.ts';
import { downloadFiles } from '../../page/src/library/downloads.ts';
import {
  macUpdateZip,
  updateIndexes,
} from '../../page/src/library/updateFiles.ts';
import { updateConfig, writeMacIndex } from '../scripts/updates.ts';
import { desktopUpdates, updateTarget } from '../src/updates.ts';

const current = '1.0.0';
const version = '1.1.0';
const file = { url: macUpdateZip, sha512: hash('sha512', 'update', 'base64') };

function fixture() {
  let info: UpdateInfo = {
    version,
    files: [file],
    path: file.url,
    sha512: file.sha512,
    releaseDate: new Date().toISOString(),
  };
  const calls: string[] = [];
  const states: UpdateState[] = [];
  const driver = Object.assign(new EventEmitter(), {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    disableDifferentialDownload: false,
    disableWebInstaller: false,
    async checkForUpdates() {
      calls.push('check');
      return {
        isUpdateAvailable: info.version !== current,
        updateInfo: info,
        versionInfo: info,
      };
    },
    async downloadUpdate() {
      calls.push('download');
      return [];
    },
    quitAndInstall(silent?: boolean, relaunch?: boolean) {
      assert.ok(silent && relaunch);
      calls.push('install');
    },
  });
  const updates = desktopUpdates(driver, current, 'macos', (state) =>
    states.push(state)
  );
  return {
    driver,
    updates,
    states,
    calls,
    release(changes: Partial<UpdateInfo>) {
      info = { ...info, ...changes };
    },
  };
}

test('choose the installed format and architecture, even with a shared Linux staging directory', () => {
  assert.equal(updateTarget('darwin', 'arm64', false, false), 'macos');
  assert.equal(updateTarget('win32', 'x64', false, false), 'windows');
  for (const arch of ['x64', 'arm64'] as const) {
    assert.equal(updateTarget('linux', arch, true, true), 'linux-' + arch);
    assert.equal(
      updateTarget('linux', arch, false, true),
      'linux-' + arch + '-deb'
    );
    assert.equal(updateTarget('linux', arch, false, false), undefined);
  }
  assert.equal(updateTarget('linux', 'ia32', true, false), undefined);
});

test('download and restart require separate choices, with a chance to cancel the close', async () => {
  const { updates, driver, states, calls } = fixture();
  assert.equal(driver.autoDownload, false);
  assert.equal(driver.autoInstallOnAppQuit, false);
  assert.equal(driver.disableWebInstaller, true);
  assert.equal(driver.disableDifferentialDownload, true);
  await updates.download();
  updates.restart(assert.fail);
  await Promise.all([updates.check(true), updates.check()]);
  assert.deepEqual(updates.state, { phase: 'available', current, version });
  assert.deepEqual(calls, ['check']);
  const pending = updates.download();
  await Promise.all([updates.download(), updates.check()]);
  await pending;
  assert.deepEqual(calls, ['check', 'download']);
  assert.deepEqual(
    states.map((s) => s.phase),
    ['checking', 'available', 'downloading', 'ready']
  );
  updates.restart(() => calls.push('close'));
  updates.keepEditing();
  assert.equal(updates.installAfterClose(), false);
  assert.deepEqual(updates.state, { phase: 'ready', current, version });
  updates.restart(() => calls.push('close'));
  updates.restart(assert.fail);
  assert.equal(updates.installAfterClose(), true);
  assert.deepEqual(calls, ['check', 'download', 'close', 'close', 'install']);
  driver.emit('error', new Error('OS installation failed'));
  assert.deepEqual(updates.state, {
    phase: 'error',
    action: 'install',
    current,
  });
});

test('progress is monotonic, bounded and hidden after a failed download', async () => {
  const { updates, driver, states } = fixture();
  await updates.check();
  driver.downloadUpdate = async () => {
    for (const percent of [Number.NaN, 50.1, 50.4, 47, 105])
      driver.emit('download-progress', { percent });
    throw new Error('Integrity check failed');
  };
  await updates.download();
  assert.deepEqual(
    states.flatMap((s) => (s.phase === 'downloading' ? [s.percent] : [])),
    [0, 50, 100]
  );
  assert.deepEqual(updates.state, {
    phase: 'error',
    action: 'download',
    current,
  });
  updates.restart(assert.fail);
  await updates.check();
  assert.deepEqual(updates.state, { phase: 'available', current, version });
});

test('background failures stay quiet, explicit checks can retry', async () => {
  const { updates, driver, release } = fixture();
  const original = driver.checkForUpdates;
  driver.checkForUpdates = async () => {
    throw new Error('Offline');
  };
  await updates.check(true);
  assert.deepEqual(updates.state, { phase: 'idle', current });
  await Promise.all([updates.check(true), updates.check()]);
  assert.deepEqual(updates.state, { phase: 'error', action: 'check', current });
  driver.checkForUpdates = original;
  release({ version: current });
  await updates.check();
  assert.deepEqual(updates.state, { phase: 'current', current });
});

test('malformed or mismatched release metadata cannot trigger downloads', async () => {
  for (const changes of [
    { files: [] },
    { files: [{ ...file, url: downloadFiles.macos }] },
    { files: [file, { ...file, url: 'https://example.com/app.zip' }] },
    { files: [{ ...file, sha512: '' }] },
    { version: '1.2.0-beta.1' },
  ]) {
    const { release, updates, calls } = fixture();
    release(changes);
    await updates.check();
    await updates.download();
    assert.deepEqual(updates.state, {
      phase: 'error',
      action: 'check',
      current,
    });
    assert.deepEqual(calls, ['check']);
  }
});

test('the release index hashes the notarized Mac ZIP, and only Windows pins a publisher', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'gt-index-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, macUpdateZip), 'update');
  await writeMacIndex(dir, version);
  const info = JSON.parse(
    await readFile(join(dir, updateIndexes.macos), 'utf8')
  );
  assert.deepEqual(info.files, [{ ...file, size: 6 }]);
  assert.equal(info.version, version);
  const env = { GT_PAGE_WINDOWS_PUBLISHER: ' Publisher ' };
  const config = JSON.parse(updateConfig('win32', env));
  assert.equal(config.publisherName, 'Publisher');
  assert.equal(config.url, 'https://gt.page/updates/');
  assert.equal(
    JSON.parse(updateConfig('darwin', env)).publisherName,
    undefined
  );
});
