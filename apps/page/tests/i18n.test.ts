import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { formatMessage, locale } from '../src/editor/locale.ts';
import { checkMessages } from '../src/editor/messages.en-US.ts';
import { dialog, workspace } from '../src/workspace/messages.en-US.ts';
import { checkTypes } from '../src/grading/checks.ts';
import { analyze } from '../src/grading/analyze.ts';

test('General Translation covers the local catalogs and has no target languages', () => {
  const config = JSON.parse(readFileSync('gt.config.json', 'utf8'));
  assert.equal(config.defaultLocale, locale);
  assert.equal(locale, 'en-US');
  assert.deepEqual(config.locales, []);
  const patterns = config.files.ts.include.map((pattern: string) =>
    pattern.replace('[locale]', locale)
  );
  assert.deepEqual(
    globSync(patterns)
      .map((file) => file.replaceAll('\\', '/'))
      .sort(),
    ['editor', 'library', 'remix', 'workspace'].map(
      (feature) => 'src/' + feature + '/messages.en-US.ts'
    )
  );
});

test('interpolated document titles stay literal even when they look like templates', () => {
  const title = '$& {limit} {title} 👋';
  assert.equal(
    formatMessage(workspace.copyTitle, { title }),
    title + ' (copy)'
  );
  assert.ok(
    formatMessage(dialog.confirmDelete, { title }).includes('“' + title + '”')
  );
  assert.equal(
    formatMessage('{amount} – {amount}', { amount: 1234 }),
    '1,234 – 1,234'
  );
});

test('all built-ins have local labels and a disabled check never changes the score', () => {
  assert.deepEqual([...checkTypes].sort(), Object.keys(checkMessages).sort());
  const snapshot = {
    text: 'We were quickly informed. Generally speaking, they probably ran very slowly.',
    runs: [{ start: 0, pos: 1 }],
  };
  const run = (disabled: string[]) =>
    analyze({ snapshot, settings: { target: 'NORMAL', disabled } });
  const report = run([]);
  assert.ok(report.issues.length > 2);
  assert.deepEqual(run(['custom', 'unknown', 'constructor']), report);
  for (const type of checkTypes) {
    assert.deepEqual(run([type]), {
      ...report,
      issues: report.issues.filter((i) => i.type !== type),
    });
  }
  assert.deepEqual(run([...checkTypes]), { ...report, issues: [] });
});
