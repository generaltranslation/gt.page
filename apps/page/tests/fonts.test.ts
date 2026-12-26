import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'postcss';
import type { ComponentProps } from 'react';
import { runnerImport } from 'vite';

test('the editor serves Katagami locally and preloads only the regular face', async () => {
  const sheet = parse(readFileSync('src/editor/page.css', 'utf8'));
  const fonts = new Map<string, string>();
  sheet.walkAtRules('font-face', (face) => {
    const fields = new Map<string, string>();
    face.walkDecls(({ prop, value }) => {
      fields.set(prop, value);
    });
    const family = fields.get('font-family')?.replaceAll(/['"]/g, '');
    if (!family?.startsWith('Katagami')) return;
    const url = fields
      .get('src')
      ?.match(/url\(['"]?(\/fonts\/[\w.-]+\.woff2)/)?.[1];
    assert.ok(url, family);
    const file = readFileSync('public' + url);
    assert.equal(file.toString('ascii', 0, 4), 'wOF2');
    fonts.set(family + ' ' + (fields.get('font-style') ?? 'normal'), url);
  });
  assert.ok(fonts.has('Katagami Text italic'));
  assert.ok(fonts.has('Katagami Mono normal'));
  const regular = fonts.get('Katagami Text normal');
  assert.ok(regular);

  type Head = { links: ComponentProps<'link'>[] };
  const { module } = await runnerImport<{
    Route: { options: { head(): Head } };
  }>('./src/routes/__root.tsx', { configFile: false });
  const { links } = module.Route.options.head();
  const preloads = links.filter(
    (link) => link.rel === 'preload' && link.as === 'font'
  );
  assert.deepEqual(
    preloads.map((link) => link.href),
    [regular]
  );
  assert.equal(preloads[0]?.crossOrigin, 'anonymous');
});
