import { cpus } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';

function cpuTimes() {
  let busy = 0;
  let total = 0;
  for (const { times } of cpus()) {
    const sum = Object.values(times).reduce((a, b) => a + b, 0);
    total += sum;
    busy += sum - times.idle;
  }
  return { busy, total };
}

// Packaging and copying an app leave macOS scanning and indexing it. Wait for
// that work to finish, but never let a busy machine block the run.
export async function settle({
  read = cpuTimes,
  wait = sleep,
  quiet = 0.2,
  samples = 5,
  limit = 90,
} = {}) {
  let previous = read();
  let calm = 0;
  for (let seconds = 1; seconds <= limit; seconds++) {
    await wait(1000);
    const next = read();
    const total = next.total - previous.total;
    const load = total > 0 ? (next.busy - previous.busy) / total : 1;
    previous = next;
    calm = load <= quiet ? calm + 1 : 0;
    if (calm === samples) return { seconds, settled: true };
  }
  return { seconds: limit, settled: false };
}
