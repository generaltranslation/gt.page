import { UserError } from '../editor/locale.ts';
import { ruleErrors } from './errors.ts';
import type { RuleSpan, RuleRequest, RuleResult } from './ruleEngine.ts';

let worker: Worker | undefined;
let queue: Promise<unknown> = Promise.resolve();

// Use a wall-clock guard as well as QuickJS interrupts. Parsing and native
// regular-expression calls may spend a long time between interrupt checks.
function run(request: RuleRequest, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const cold = !worker;
  let current: Worker;
  try {
    current = worker ??= new Worker(
      new URL('./rule.worker.ts', import.meta.url),
      {
        type: 'module',
      }
    );
  } catch {
    throw new UserError(ruleErrors.unavailable);
  }

  return new Promise<RuleSpan[]>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    function cleanup() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      current.onmessage = current.onerror = current.onmessageerror = null;
    }
    function reset(reason: unknown) {
      cleanup();
      current.terminate();
      worker = undefined;
      reject(reason);
    }
    const abort = () => reset(signal?.reason);
    const unavailable = () => reset(new UserError(ruleErrors.unavailable));
    function send() {
      clearTimeout(timer);
      timer = setTimeout(() => reset(new UserError(ruleErrors.limit)), 1500);
      current.postMessage(request);
    }

    signal?.addEventListener('abort', abort, { once: true });
    current.onerror = current.onmessageerror = unavailable;
    current.onmessage = ({
      data,
    }: MessageEvent<RuleResult | { ready: true }>) => {
      if ('ready' in data) return send();
      if (
        'error' in data &&
        (data.error === ruleErrors.unavailable ||
          !Object.values(ruleErrors).includes(data.error))
      )
        return unavailable();
      cleanup();
      if ('error' in data) reject(new UserError(data.error));
      else resolve(data.matches);
    };
    if (cold) timer = setTimeout(unavailable, 10_000);
    else send();
  });
}

export function evaluateRule(
  source: string,
  text: string,
  signal?: AbortSignal
) {
  const job = queue.then(() => run({ source, text }, signal));
  queue = job.catch(() => undefined);
  return job;
}
