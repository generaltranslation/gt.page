import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { appImageShortcut } from '../src/appImage.ts';
import { appId, appOrigin } from '../../page/src/library/platform.ts';

const frame = { url: appOrigin + '/', detached: false };

async function fixture(t: TestContext) {
  const home = await mkdtemp(join(tmpdir(), 'gt-appimage-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const dataHome = join(home, 'app data');
  const image = join(home, 'GT Page.AppImage');
  const icon = join(home, 'icon.png');
  await writeFile(image, 'portable');
  await writeFile(icon, 'artwork');
  return {
    paths: { home, profile: home, dataHome, image, icon },
    entry: join(dataHome, 'applications', appId + '.AppImage.desktop'),
    icon: join(dataHome, 'icons/hicolor/512x512/apps', appId + '.AppImage.png'),
  };
}

test('the AppImage launcher uses XDG data, keeps the original and offers only once', async (t) => {
  const { paths, entry, icon } = await fixture(t);
  const setup = appImageShortcut(paths);
  const first = setup.request(frame, 'offer');
  assert.equal(await setup.request(frame, 'offer'), undefined);
  assert.equal(await first, paths.image);
  const adding = setup.request(frame, 'add');
  assert.equal(await setup.request(frame, 'add'), false);
  assert.equal(await adding, true);
  assert.equal(await setup.request(frame, 'add'), false);
  const contents = await readFile(entry, 'utf8');
  assert.ok(
    contents.includes(
      'Exec="' + paths.image.replaceAll('\\', '\\\\\\\\') + '"\n'
    )
  );
  assert.ok(contents.includes('Icon=' + appId + '.AppImage\n'));
  assert.equal(await readFile(icon, 'utf8'), 'artwork');
  assert.equal(await readFile(paths.image, 'utf8'), 'portable');
  assert.equal(
    await appImageShortcut(paths).request(frame, 'offer'),
    undefined
  );
});

test('Skip persists without adding anything to Applications', async (t) => {
  const { paths } = await fixture(t);
  const setup = appImageShortcut(paths);
  assert.equal(await setup.request(frame, 'offer'), paths.image);
  await setup.request(frame, 'skip');
  assert.equal(await setup.request(frame, 'add'), false);
  assert.equal(
    await appImageShortcut(paths).request(frame, 'offer'),
    undefined
  );
  assert.equal(existsSync(paths.dataHome), false);
});

test('only the original editor document can accept a pending offer', async (t) => {
  const { paths } = await fixture(t);
  const setup = appImageShortcut(paths);
  const editor = { ...frame };
  for (const invalid of [
    null,
    { ...frame, detached: true },
    { ...frame, url: appOrigin + '.example/' },
  ]) {
    assert.equal(await setup.request(invalid, 'offer'), undefined);
  }
  assert.equal(await setup.request(editor, 'add'), false);
  assert.equal(await setup.request(editor, 'offer'), paths.image);
  assert.equal(await setup.request(frame, 'add'), false);
  assert.equal(
    await setup.request(editor, { action: 'add', image: 'other' }),
    false
  );
  editor.detached = true;
  assert.equal(await setup.request(editor, 'add'), undefined);
  editor.detached = false;
  setup.reset();
  assert.equal(await setup.request(editor, 'add'), false);
  assert.equal(await setup.request(editor, 'offer'), undefined);
  assert.equal(existsSync(paths.dataHome), false);
});

test('navigation during setup invalidates an outstanding offer', async (t) => {
  const { paths } = await fixture(t);
  const setup = appImageShortcut(paths);
  const offer = setup.request(frame, 'offer');
  setup.reset();
  assert.equal(await offer, undefined);
  assert.equal(await setup.request(frame, 'add'), false);
  assert.equal(existsSync(paths.dataHome), false);
});

test('unsafe paths cannot inject launcher keys or replace existing files', async (t) => {
  const { paths, entry, icon } = await fixture(t);
  for (const image of [
    'relative',
    paths.image + '\nExec=other',
    paths.image + '=',
  ]) {
    const setup = appImageShortcut({ ...paths, image });
    assert.equal(await setup.request(frame, 'offer'), undefined);
    assert.equal(await setup.request(frame, 'add'), false);
  }
  await mkdir(dirname(entry), { recursive: true });
  await writeFile(entry, 'existing');
  const setup = appImageShortcut(paths);
  assert.equal(await setup.request(frame, 'offer'), paths.image);
  assert.equal(await setup.request(frame, 'add'), false);
  assert.equal(await readFile(entry, 'utf8'), 'existing');
  assert.equal(existsSync(icon), false);
  await rm(entry);
  assert.equal(await setup.request(frame, 'add'), true);
  assert.ok(existsSync(entry));
});

test(
  'Exec quotes the entire path and escapes desktop field codes',
  { skip: process.platform === 'win32' },
  async (t) => {
    const { paths } = await fixture(t);
    const image = join(paths.home, 'GT "$" `%u` \\.AppImage');
    await writeFile(image, 'portable');
    const setup = appImageShortcut({ ...paths, image, dataHome: 'relative' });
    assert.equal(await setup.request(frame, 'offer'), image);
    assert.equal(await setup.request(frame, 'add'), true);
    const entry = join(
      paths.home,
      '.local/share/applications',
      appId + '.AppImage.desktop'
    );
    const contents = await readFile(entry, 'utf8');
    assert.ok(
      contents.includes(
        'Exec="' +
          paths.home +
          String.raw`/GT \\"\\$\\" ` +
          '\\\\`%%u\\\\` ' +
          String.raw`\\\\.AppImage"`
      )
    );
  }
);
