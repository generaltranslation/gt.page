import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { Arch, Platform, type CliOptions } from 'electron-builder';
import {
  buildInstallers,
  installerTarget,
  linuxExecutable,
} from '../scripts/installers.ts';
import { downloadFiles } from '../../page/src/library/downloads.ts';
import { updateIndexes } from '../../page/src/library/updateFiles.ts';
import { updateFeed } from '../scripts/updates.ts';

async function downloads(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'gt-installers-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function staging({ config }: CliOptions) {
  assert.ok(config && typeof config === 'object' && config.directories?.output);
  return config.directories.output;
}

test('installers use the staged app and match the web download filenames', async (t) => {
  assert.equal(installerTarget([]), undefined);
  assert.equal(installerTarget(['--release', '--target=windows']), undefined);
  for (const [platform, arch, files] of [
    ['win32', 'x64', [downloadFiles.windows, updateIndexes.windows]],
    [
      'linux',
      'x64',
      [
        downloadFiles['linux-x64'],
        downloadFiles['linux-x64-deb'],
        updateIndexes['linux-x64'],
      ],
    ],
    [
      'linux',
      'arm64',
      [
        downloadFiles['linux-arm64'],
        downloadFiles['linux-arm64-deb'],
        updateIndexes['linux-arm64'],
      ],
    ],
  ] as const) {
    const target = platform === 'win32' ? 'windows' : 'linux-' + arch;
    assert.deepEqual(installerTarget(['--target=' + target]), {
      platform,
      arch,
    });
    const output = await downloads(t);
    const folder = join('packages', 'GT Page-' + platform + '-' + arch);
    await buildInstallers(folder, platform, arch, output, async (options) => {
      assert.equal(options.prepackaged, folder);
      assert.equal(options.publish, 'never');
      const { config, targets } = options;
      assert.ok(config && typeof config === 'object');
      assert.deepEqual(config.publish, updateFeed);
      if (platform === 'win32') {
        assert.deepEqual(
          targets,
          Platform.WINDOWS.createTarget('nsis', Arch.x64)
        );
        assert.equal(config.nsis?.artifactName, files[0]);
        assert.equal(config.nsis.oneClick, false);
        assert.equal(config.nsis.perMachine, false);
        assert.equal(config.nsis.runAfterFinish, true);
        assert.equal(config.nsis.createStartMenuShortcut, true);
        assert.equal(config.nsis.createDesktopShortcut, true);
        assert.ok(config.nsis.installerSidebar);
        const bitmap = await readFile(config.nsis.installerSidebar);
        assert.equal(bitmap.toString('ascii', 0, 2), 'BM');
        assert.equal(bitmap.readUInt32LE(2), bitmap.length);
        assert.equal(bitmap.readUInt32LE(18), 164);
        assert.equal(bitmap.readUInt32LE(22), 314);
        assert.equal(bitmap.readUInt16LE(28), 24);
        assert.deepEqual(new Set(bitmap.subarray(54)), new Set([64, 255]));
        const font = await readFile(join(staging(options), 'KatagamiText.ttf'));
        assert.equal(font.readUInt32BE(), 0x00010000);
        assert.match(
          await readFile(join(staging(options), 'Katagami-OFL.txt'), 'utf8'),
          /SIL OPEN FONT LICENSE/i
        );
      } else {
        assert.deepEqual(
          targets,
          Platform.LINUX.createTarget(['AppImage', 'deb'], Arch[arch])
        );
        assert.equal(config.linux?.executableName, linuxExecutable);
        assert.equal(config.linux.syncDesktopName, true);
        assert.ok(config.linux.icon);
        assert.equal(
          config.linux.desktop?.entry?.GenericName,
          'Word Processor'
        );
        assert.equal(config.appImage?.artifactName, files[0]);
        assert.equal(config.deb?.artifactName, files[1]);
      }
      for (const file of [...files, 'metadata.yml'])
        await writeFile(join(staging(options), file), 'packaged');
      return [];
    });
    assert.deepEqual((await readdir(output)).sort(), [...files].sort());
  }
});

test('missing update metadata leaves the existing installer and index intact', async (t) => {
  const output = await downloads(t);
  const files = [downloadFiles.windows, updateIndexes.windows];
  for (const file of files) await writeFile(join(output, file), 'original');
  await assert.rejects(
    buildInstallers('app', 'win32', 'x64', output, async (options) => {
      await writeFile(join(staging(options), downloadFiles.windows), 'new');
      return [];
    }),
    /latest\.yml/
  );
  assert.deepEqual((await readdir(output)).sort(), [...files].sort());
  for (const file of files)
    assert.equal(await readFile(join(output, file), 'utf8'), 'original');
});

test('a failed installer build leaves the previous downloads intact', async (t) => {
  const output = await downloads(t);
  const image = downloadFiles['linux-arm64'];
  const previous = join(output, image);
  await writeFile(previous, 'old');
  await assert.rejects(
    buildInstallers('app', 'linux', 'arm64', output, async (options) => {
      await writeFile(join(staging(options), image), 'new');
      throw new Error('deb failed');
    }),
    /deb failed/
  );
  assert.deepEqual(await readdir(output), [image]);
  assert.equal(await readFile(previous, 'utf8'), 'old');
});
