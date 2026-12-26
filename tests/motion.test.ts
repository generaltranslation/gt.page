import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'postcss';
import { checkMotion, owner } from '../scripts/check-motion.ts';

const css = readFileSync(owner, 'utf8');

test('shared surfaces use the docs timing, scale and fade', () => {
  assert.deepEqual(checkMotion(owner, css), []);
  const root = parse(css);
  const tokens = new Map<string, string>();
  root.walkDecls(/^--popover-/, ({ prop, value }) => {
    tokens.set(prop, value);
  });
  assert.equal(tokens.get('--popover-motion'), '100ms ease');
  assert.equal(tokens.get('--popover-scale'), '0.9');
  assert.deepEqual(tokens.get('--popover-transition')?.split(/,\s*/), [
    'opacity var(--popover-motion)',
    'scale var(--popover-motion)',
  ]);
});

test('panels, closed menus and native pickers start transparent at the shared scale', () => {
  const starts = new Map<string, Record<string, string>>();
  parse(css).walkRules((rule) => {
    const parent = rule.parent;
    const key =
      parent?.type === 'atrule' && parent.name === 'keyframes'
        ? parent.params + ' ' + rule.selector
        : rule.selector;
    const styles = starts.get(key) ?? {};
    rule.each((node) => {
      if (node.type === 'decl') styles[node.prop] = node.value;
    });
    starts.set(key, styles);
  });
  for (const key of [
    'popover-in from',
    '.menu[inert]',
    'select::picker(select)',
  ]) {
    const styles = starts.get(key);
    assert.equal(styles?.opacity, '0', key);
    assert.equal(styles?.scale, 'var(--popover-scale)', key);
  }
  assert.equal(starts.get('.menu[inert]')?.visibility, 'hidden');
  assert.equal(starts.get('select:open::picker(select)')?.opacity, '1');
  assert.equal(starts.get('select:open::picker(select)')?.scale, '1');
});

test('motion lint rejects local overrides and allows unrelated UI transitions', () => {
  const file = 'src/workspace/host.css';
  for (const rule of [
    '.account-menu { animation: slide 250ms }',
    '[data-sidebar] { transition-duration: 1s }',
    ':root { --popover-motion: 5s }',
  ])
    assert.equal(checkMotion(file, rule).length, 1);
  assert.deepEqual(checkMotion(file, '.meter { transition: width 300ms }'), []);
  assert.deepEqual(
    checkMotion(file, '.library-toggle { transition: color 100ms }'),
    []
  );
});

test('motion lint catches missing controls, independent timings and reduced-motion regressions', () => {
  for (const regression of [
    css.replaceAll('[data-sidebar]', '.different'),
    css.replace(':where([data-enter])', ''),
    css.replaceAll('no-preference', 'reduce'),
    css.replace('popover-in var(--popover-motion)', 'popover-in 1s'),
  ])
    assert.ok(checkMotion(owner, regression).length);
});
