import assert from 'node:assert/strict';
import test from 'node:test';
import {
  scheduleSaveStatus,
  type SaveStatus,
} from '../src/workspace/saveStatus.ts';

function indicator() {
  const changes: SaveStatus[] = [];
  let cancel: (() => void) | undefined;
  function update(status: SaveStatus) {
    cancel?.();
    cancel = scheduleSaveStatus(changes.at(-1) ?? 'saved', status, (next) =>
      changes.push(next)
    );
  }
  return { changes, update };
}

test('ordinary typing leaves the Saved indicator untouched', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { changes, update } = indicator();
  for (let i = 0; i < 20; i++) {
    update('saving');
    t.mock.timers.tick(15);
    update('saved');
    t.mock.timers.tick(60);
  }
  t.mock.timers.tick(1000);
  assert.deepEqual(changes, []);
});

test('a slow save stays visible through short gaps between edits', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { changes, update } = indicator();
  update('saving');
  t.mock.timers.tick(200);
  assert.deepEqual(changes, []);
  t.mock.timers.tick(100);
  assert.deepEqual(changes, ['saving']);
  update('saved');
  t.mock.timers.tick(200);
  update('saving');
  t.mock.timers.tick(500);
  assert.deepEqual(changes, ['saving']);
  update('saved');
  t.mock.timers.tick(500);
  assert.deepEqual(changes, ['saving', 'saved']);
});

test('failures appear immediately and a retry needs to succeed before Saved', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { changes, update } = indicator();
  update('saving');
  update('unsaved');
  assert.deepEqual(changes, ['unsaved']);
  t.mock.timers.tick(1000);
  update('saving');
  t.mock.timers.tick(100);
  assert.deepEqual(changes, ['unsaved']);
  update('saved');
  t.mock.timers.tick(1000);
  assert.deepEqual(changes, ['unsaved', 'saved']);
});
