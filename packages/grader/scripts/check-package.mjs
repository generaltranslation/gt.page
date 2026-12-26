// Exercise the tarball outside the workspace so local links cannot mask missing files.
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cwd = mkdtempSync(join(tmpdir(), 'gt-grader-'));
const options = { cwd, stdio: 'inherit' };
try {
  execFileSync('pnpm', ['pack', '--pack-destination', cwd], {
    stdio: 'inherit',
  });
  const [archive] = readdirSync(cwd);
  writeFileSync(join(cwd, 'package.json'), '{"private":true,"type":"module"}');
  execFileSync(
    'npm',
    [
      'install',
      '--offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      './' + archive,
    ],
    options
  );
  copyFileSync('scripts/consumer.mts', join(cwd, 'consumer.mts'));
  execFileSync(process.execPath, ['consumer.mts'], options);
  execFileSync(
    'tsc',
    [
      '--strict',
      '--noEmit',
      '--target',
      'ES2022',
      '--module',
      'NodeNext',
      '--allowImportingTsExtensions',
      '--typeRoots',
      join(process.cwd(), 'node_modules/@types'),
      'consumer.mts',
    ],
    options
  );
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
