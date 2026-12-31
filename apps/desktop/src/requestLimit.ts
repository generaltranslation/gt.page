import timers from 'node:timers/promises';

// Each provider admits one job at a time. Wait before acquiring credentials,
// then count the call at dispatch, even if the renderer later cancels it.
export function createRequestLimit(perMinute: number) {
  const calls: number[] = [];
  async function wait(signal: AbortSignal) {
    while (calls.length >= perMinute) {
      const remaining = calls[0]! + 60_000 - performance.now();
      if (remaining <= 0) calls.shift();
      else await timers.setTimeout(Math.ceil(remaining), undefined, { signal });
    }
  }
  function record() {
    calls.push(performance.now());
  }
  return { wait, record };
}
