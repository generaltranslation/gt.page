import assert from 'node:assert/strict';
import test from 'node:test';
import { watchGoogle } from '../src/library/googlePoll.ts';

test('the visible editor checks from request start, never overlaps reads and resumes immediately', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 200 });
  const visibility = Object.assign(new EventTarget(), { hidden: false });
  const times: number[] = [];
  let done!: () => void;
  const stop = watchGoogle(
    () => {
      times.push(Date.now());
      return new Promise<void>((r) => {
        done = r;
      });
    },
    undefined,
    visibility
  );
  assert.deepEqual(times, [200]);
  t.mock.timers.tick(240);
  done();
  await Promise.resolve();
  t.mock.timers.tick(110);
  assert.deepEqual(times, [200, 550]);
  t.mock.timers.tick(1000);
  assert.deepEqual(times, [200, 550]);
  done();
  await Promise.resolve();
  t.mock.timers.tick(1);
  assert.equal(times.length, 3);
  visibility.hidden = true;
  visibility.dispatchEvent(new Event('visibilitychange'));
  done();
  await Promise.resolve();
  t.mock.timers.tick(60000);
  assert.equal(times.length, 3);
  visibility.hidden = false;
  visibility.dispatchEvent(new Event('visibilitychange'));
  assert.equal(times.length, 4);
  stop();
  done();
  await Promise.resolve();
  visibility.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(3000);
  assert.equal(times.length, 4);
});

test('a changed revision triggers the next check at the end of its read budget', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 5000 });
  const visibility = Object.assign(new EventTarget(), { hidden: false });
  const poll = t.mock.fn(async () => 500);
  const cancel = watchGoogle(poll, undefined, visibility);
  await Promise.resolve();
  t.mock.timers.tick(499);
  assert.equal(poll.mock.callCount(), 1);
  t.mock.timers.tick(1);
  assert.equal(poll.mock.callCount(), 2);
  cancel();
});
