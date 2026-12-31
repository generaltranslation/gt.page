import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { build } from 'esbuild';
import { png } from './icon.mjs';
import { frameShell } from '../../page/src/remix/frameShell.ts';
import { appOrigin } from '../../page/src/library/platform.ts';
import * as prompts from '../../page/src/remix/prompts.server.ts';

// Read just the public app identifier. Never load the file into the bundle.
const local = new URL('../../page/.env.local', import.meta.url);
const githubClientId =
  process.env.GT_PAGE_GITHUB_CLIENT_ID ??
  (existsSync(local)
    ? parseEnv(readFileSync(local, 'utf8')).GT_PAGE_GITHUB_CLIENT_ID
    : undefined);

await build({
  entryPoints: ['src/main.ts', 'src/preload.ts'],
  outdir: 'dist',
  outExtension: { '.js': '.cjs' },
  bundle: true,
  platform: 'node',
  target: 'node24',
  external: ['electron'],
  plugins: [
    {
      name: 'embed-prompts',
      setup(builder) {
        builder.onLoad({ filter: /prompts\.server\.ts$/ }, () => ({
          contents: JSON.stringify(prompts),
          loader: 'json',
        }));
      },
    },
  ],
  define: {
    'import.meta.env': 'undefined',
    'process.env.GT_PAGE_GITHUB_CLIENT_ID': JSON.stringify(
      githubClientId?.trim() || ''
    ),
  },
});

await writeFile('dist/renderer/preview.html', frameShell(appOrigin));
await writeFile('dist/icon.png', png(512));
