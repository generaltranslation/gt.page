import { readFileSync } from 'node:fs';
import { findPackageJSON } from 'node:module';

// Resolve the installed dependency at build time, including in a standalone app.
const manifest = findPackageJSON('gt-grader', import.meta.url);
if (!manifest) throw new Error('Could not locate the installed gt-grader.');
const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as {
  version: string;
};

export const graderMetadata = {
  'import.meta.env.GT_GRADER_VERSION': JSON.stringify(version),
};
