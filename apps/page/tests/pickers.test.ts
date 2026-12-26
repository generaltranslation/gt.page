import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'postcss';
import { owner } from '../scripts/check-motion.ts';

const optionSelector = /(?:^|[\s>+~,(])option(?![\w-])|::checkmark\b/i;

test('only the shared picker stylesheet styles option rows', () => {
  for (const file of globSync('src/**/*.css')) {
    if (file.replaceAll('\\', '/') === owner) continue;
    parse(readFileSync(file, 'utf8'), { from: file }).walkRules((rule) => {
      assert.doesNotMatch(
        rule.selector,
        optionSelector,
        file +
          ':' +
          rule.source?.start?.line +
          ' Keep picker row styles in ' +
          owner
      );
    });
  }
});

const sheet = parse(readFileSync(owner, 'utf8'));

test('shared controls leave the Google Picker dialog and frame layout alone', () => {
  // Google inserts div.picker.picker-dialog-content around its iframe.
  // The editor's flex layout on this wrapper collapses the frame to 1px.
  sheet.walkRules((rule) => {
    for (const selector of rule.selectors) {
      assert.doesNotMatch(selector, /^\.picker(?![\w-])/);
    }
  });
});

function optionStyles(properties: RegExp) {
  const styles: Record<string, Record<string, string>> = {};
  sheet.walkRules(optionSelector, (rule) => {
    const parent = rule.parent;
    const forced =
      parent?.type === 'atrule' &&
      parent.name === 'media' &&
      parent.params === '(forced-colors: active)';
    rule.walkDecls(properties, (decl) => {
      assert.ok(
        !decl.important,
        'Keep picker states overridable by forced colors'
      );
      for (const selector of rule.selectors) {
        const key = forced ? 'forced ' + selector : selector;
        if (key === 'option:hover' || key === 'option:focus-visible') {
          assert.ok(
            !styles['option:checked'],
            'Declare selected styles after hover and focus'
          );
        }
        (styles[key] ??= {})[decl.prop] = decl.value;
      }
    });
  });
  return styles;
}

test('picker labels share one inset and the checkmark consumes no space', () => {
  const layout = optionStyles(
    /^(?:display|content|padding|margin|text-indent|gap|grid-template-columns)\b/
  );
  assert.deepEqual(layout, {
    option: { padding: '6px 8px' },
    'option::checkmark': { display: 'none' },
  });
});

test('highlight the selected row through hover, keyboard focus and forced colors', () => {
  const colors = optionStyles(/^(?:background|color)\b/);
  assert.deepEqual(colors, {
    'option:hover': { background: 'var(--hover)' },
    'option:focus-visible': { background: 'var(--hover)' },
    'option:checked': { background: 'var(--active)', color: 'var(--blue)' },
    'forced option:checked': {
      background: 'Highlight',
      color: 'HighlightText',
    },
  });
});
