// Each tarball must work without its workspace or the other package.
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

function checkPackage(directory, consumer) {
  const cwd = mkdtempSync(join(tmpdir(), 'gt-grader-'));
  const options = { cwd, stdio: 'inherit' };
  try {
    execFileSync('pnpm', ['pack', '--pack-destination', cwd], {
      cwd: directory,
      stdio: 'inherit',
    });
    const [archive] = readdirSync(cwd);
    writeFileSync(
      join(cwd, 'package.json'),
      '{"private":true,"type":"module"}'
    );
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
    copyFileSync(join('scripts', consumer), join(cwd, consumer));
    execFileSync(process.execPath, [consumer], options);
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
        consumer,
      ],
      options
    );
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

checkPackage('.', 'consumer.mts');
checkPackage('../en', 'english-consumer.mts');
