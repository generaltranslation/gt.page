import { build } from 'esbuild';
import { readFileSync, readdirSync } from 'node:fs';

// Keep the sandbox offline. Its dependencies are prebuilt once and included
// only when customizing, never pulled from a package CDN at runtime.
const packages = [
  'react',
  'react/jsx-runtime',
  'react-dom/client',
  'mdast-util-from-markdown',
  'mdast-util-frontmatter',
  'mdast-util-gfm',
  'mdast-util-mdx',
  'micromark-extension-frontmatter',
  'micromark-extension-gfm',
  'micromark-extension-mdxjs',
  ...[
    'commands',
    'history',
    'keymap',
    'model',
    'schema-basic',
    'schema-list',
    'state',
    'view',
  ].map((name) => 'prosemirror-' + name),
];

// Importing lucide's full namespace would pull in thousands of unused icons.
const icons = new Set();
for (const file of readdirSync('src/editor').filter((name) =>
  name.endsWith('.tsx')
)) {
  const source = readFileSync('src/editor/' + file, 'utf8');
  for (const match of source.matchAll(
    /import\s*\{([^{}]*)\}\s*from\s*['"]lucide-react['"]/g
  )) {
    for (const member of match[1].split(',')) {
      const name = member.trim().split(/\s+/)[0];
      if (name && name !== 'type') icons.add(name);
    }
  }
}

async function bundle(deps) {
  const imports = deps.map((pkg, i) => `import * as m${i} from '${pkg}';`);
  const entries = deps.map((pkg, i) => `'${pkg}':m${i}`);

  const names = [...icons].join(',');
  imports.push(`import {${names}} from 'lucide-react';`);
  entries.push(`'lucide-react':{${names}}`);
  await build({
    stdin: {
      contents:
        imports.join('\n') +
        '\nglobalThis.vendor = {' +
        entries.join(',') +
        '};',
      resolveDir: process.cwd(),
    },
    bundle: true,
    minify: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    define: { 'process.env.NODE_ENV': '"production"' },
    outfile: 'public/vendor.js',
  });
}

await bundle(packages);
