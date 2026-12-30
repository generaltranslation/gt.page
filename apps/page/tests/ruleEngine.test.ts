import assert from 'node:assert/strict';
import test from 'node:test';
import { ruleErrors } from '../src/remix/errors.ts';
import { createRuleEngine, type RuleRequest } from '../src/remix/ruleEngine.ts';
import { evaluateRule } from '../src/remix/ruleRuntime.ts';
import { ruleLimits } from '../src/remix/rules.ts';

const run = await createRuleEngine();

test('TypeScript generators and arrays use the original UTF-16 offsets', () => {
  const text = '😀\0However,\nhowever?';
  const matches = [
    { start: 3, end: 10 },
    { start: 12, end: 19 },
  ];
  const source = `
    function* detect(text: string) {
      for (const m of text.matchAll(/however/gi))
        yield { start: m.index!, end: m.index! + m[0].length };
    }
  `;
  assert.deepEqual(run({ source, text }), { matches });
  assert.deepEqual(
    run({
      source: 'const detect = (t: string) => [{start:0, end:t.indexOf("H")}]',
      text,
    }),
    { matches: [{ start: 0, end: 3 }] }
  );
});

test('a rule has no browser, Node, user callbacks or state from other runs', () => {
  const source = `
    function detect(text) {
      if (globalThis.last || ["fetch", "postMessage", "WebSocket", "document",
        "window", "indexedDB", "localStorage", "process", "require", "emit"]
        .some(key => key in globalThis)) throw Error("unexpected access")
      globalThis.last = text
      return []
    }
  `;
  for (const text of ['first document', 'second document'])
    assert.deepEqual(run({ source, text }), { matches: [] });
});

test('a bad span rejects the entire rule, including partial findings', () => {
  const text = 'a😀\nb';
  for (const span of [
    '-1,1',
    '0,0',
    '4,3',
    '1,6',
    '1,2',
    '2,3',
    '1,5',
    '0,1.2',
    '0,Infinity',
    '0,"1"',
    '0,{valueOf(){return 1}}',
  ]) {
    const source = `function* detect(){
      yield { start: 0, end: 1 }
      const [start,end] = [${span}]
      yield {start, end}
    }`;
    assert.deepEqual(run({ source, text }), { error: ruleErrors.range }, span);
  }
});

test('exceptions and diagnostics never copy document data out of the VM', () => {
  const text = 'private words';
  for (const source of [
    'function detect(t) {throw new Error(t)}',
    'function detect(t) {throw {get message(){while(true){}}, stack:t}}',
    'function detect(t) {return Promise.resolve([])}',
    'function detect(t) {return null}',
  ])
    assert.deepEqual(run({ source, text }), { error: ruleErrors.failed });
  for (const source of ['function* detect(', 'const misspelled = () => []'])
    assert.deepEqual(run({ source, text }), { error: ruleErrors.syntax });
});

test('bounds source, input, matches, memory and execution, then runs another rule', () => {
  const text = 'test';
  const source = 'function detect(){return []}';
  assert.deepEqual(run({ source: 'x'.repeat(ruleLimits.source + 1), text }), {
    error: ruleErrors.input,
  });
  assert.deepEqual(run({ source, text: 'x'.repeat(1_000_001) }), {
    error: ruleErrors.input,
  });
  assert.deepEqual(
    run({
      source: 'function* detect(){while(true) yield {start:0,end:1}}',
      text,
    }),
    { error: ruleErrors.limit }
  );
  assert.deepEqual(
    run({
      source: 'function detect(){new ArrayBuffer(64*1024*1024);return []}',
      text,
    }),
    { error: ruleErrors.failed }
  );
  assert.deepEqual(
    run({
      source: 'function* detect(){yield {get start(){while(true){}}}}',
      text,
    }),
    { error: ruleErrors.limit }
  );
  assert.deepEqual(run({ source, text }), { matches: [] });
});

test('a hung worker is terminated before the next queued rule starts', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const requests: RuleRequest[] = [];
  let terminated = 0;
  class Worker {
    onmessage?: (event: { data: unknown }) => void;
    constructor() {
      queueMicrotask(() => this.onmessage?.({ data: { ready: true } }));
    }
    postMessage(request: RuleRequest) {
      requests.push(request);
      if (request.source === 'good')
        this.onmessage?.({ data: { matches: [] } });
      if (request.source === 'leak')
        this.onmessage?.({ data: { error: request.text } });
    }
    terminate() {
      terminated++;
    }
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  Object.defineProperty(globalThis, 'Worker', {
    configurable: true,
    value: Worker,
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'Worker', previous);
    else Reflect.deleteProperty(globalThis, 'Worker');
  });
  const hung = assert.rejects(evaluateRule('hung', 'one'), {
    message: ruleErrors.limit,
  });
  const cancelled = new AbortController();
  const skipped = assert.rejects(
    evaluateRule('skip', 'two', cancelled.signal),
    { name: 'AbortError' }
  );
  cancelled.abort();
  const good = evaluateRule('good', 'three');
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(requests, [{ source: 'hung', text: 'one' }]);
  t.mock.timers.tick(1500);
  await Promise.all([hung, skipped]);
  assert.deepEqual(await good, []);
  assert.equal(terminated, 1);
  assert.deepEqual(requests.at(1), { source: 'good', text: 'three' });
  await assert.rejects(evaluateRule('leak', 'private draft'), {
    message: ruleErrors.unavailable,
  });
  assert.equal(terminated, 2);
});
