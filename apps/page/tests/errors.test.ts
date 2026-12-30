import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatError,
  formatMessage,
  UserError,
  userMessage,
} from '../src/editor/locale.ts';
import { compilerErrors } from '../src/remix/errors.ts';
import { workspaceErrors } from '../src/workspace/errors.ts';

test('an error states the problem, known cause, reassurance, fix and alternative in order', () => {
  assert.equal(
    formatError({
      whatHappened: 'The draft didn’t save.',
      reassurance: 'Your text is still in this tab.',
      why: 'Browser storage is full.',
      wayOut: 'You can also download a copy.',
      fix: 'Free up space and save again.',
    }),
    'The draft didn’t save. Browser storage is full. Your text is still in this tab. Free up space and save again. You can also download a copy.'
  );
  assert.equal(
    workspaceErrors.save,
    'The browser couldn’t save this draft. Download a copy before closing this tab.'
  );
});

test('formatting error templates preserves literal filenames and unknown exceptions stay private', () => {
  const file = 'notes-$&-{name}.tsx';
  const message = formatMessage(compilerErrors.missingModule, {
    file,
    name: 'utils',
  });
  assert.ok(message.startsWith(file + ' imports utils,'));
  const cause = new Error('a secret in a browser exception');
  const known = new UserError(message, { cause });
  assert.equal(userMessage(known, workspaceErrors.save), message);
  assert.equal(known.cause, cause);
  for (const exception of [
    cause,
    cause.message,
    { message: cause.message },
    null,
  ]) {
    assert.equal(
      userMessage(exception, workspaceErrors.save),
      workspaceErrors.save
    );
  }
});
