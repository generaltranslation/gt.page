import { build } from 'esbuild';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { buildInstallerArt } from './installerArt.ts';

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

// Each installer must be self-contained. The worker receives just these
// functions, without any of the UI packages. YAML stays lazy in both contexts.
async function installer(name, contents) {
  const { outputFiles } = await build({
    stdin: { contents, resolveDir: process.cwd() },
    bundle: true,
    minify: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    write: false,
  });
  return `function ${name}(){${outputFiles[0].text}}`;
}

const grader = await installer(
  'installGrader',
  `import * as grader from 'gt-grader';
   import * as plugins from 'gt-grader/plugins';
   globalThis.vendor ??= {};
   globalThis.vendor['gt-grader'] = grader;
   globalThis.vendor['gt-grader/plugins'] = plugins;`
);

const parser = await installer(
  'installYaml',
  `import {isMap, isScalar, isSeq, parseAllDocuments} from 'yaml';
   globalThis.vendor.yaml = {isMap, isScalar, isSeq, parseAllDocuments};`
);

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
    footer: {
      js: [grader, parser].join('\n'),
    },
    outfile: 'public/vendor.js',
  });
}

// Consent screens can crop the logo to a circle or use a dark background.
// Rasterize the same GT globe on white, with room around the edges.
const mark = readFileSync('public/gt-logo.svg', 'utf8');
const logo = new Resvg(
  '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">' +
    '<rect width="256" height="256" fill="white"/>' +
    mark.replace('<svg ', '<svg x="36" y="36" width="184" height="184" ') +
    '</svg>'
);
writeFileSync('public/oauth/logo.png', logo.render().asPng());
await Promise.all([bundle(packages), buildInstallerArt()]);
