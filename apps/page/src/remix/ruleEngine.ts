import release from '@jitl/quickjs-wasmfile-release-sync';
import {
  newQuickJSWASMModuleFromVariant,
  newVariant,
  Scope,
} from 'quickjs-emscripten-core';
import { transform } from 'sucrase';
import { ruleErrors } from './messages.en-US.ts';
import { ruleLimits } from './rules.ts';

export type RuleSpan = { start: number; end: number };
export type RuleRequest = { source: string; text: string };
export type RuleResult = { matches: RuleSpan[] } | { error: string };

function splitsPair(text: string, index: number) {
  const before = text.charCodeAt(index - 1);
  const after = text.charCodeAt(index);
  return (
    before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff
  );
}

// Keep iteration and property access inside QuickJS. The private callback only
// accepts primitive numbers. Never copy a user object, exception or stack out.
// JSON encoding preserves embedded NULs and unpaired UTF-16 code units across
// the C string boundary. Capture the parser before running any rule code.
const scan = `
  (parse => (detect, input, emit) => {
    "use strict";
    for (const span of detect(parse(input))) {
      if (!emit(span?.start, span?.end)) break;
    }
  })(JSON.parse)
`;

// The worker reuses the WASM module, never the JS heap or globals of a rule.
export async function createRuleEngine(wasmLocation?: string) {
  const module = await newQuickJSWASMModuleFromVariant(
    wasmLocation ? newVariant(release, { wasmLocation }) : release
  );
  return ({ source, text }: RuleRequest): RuleResult => {
    if (source.length > ruleLimits.source || text.length > ruleLimits.text)
      return { error: ruleErrors.input };

    let code: string;
    try {
      code = transform(source, {
        transforms: ['typescript'],
        disableESTransforms: true,
        production: true,
      }).code;
    } catch {
      return { error: ruleErrors.syntax };
    }

    return Scope.withScope(({ manage }) => {
      const deadline = performance.now() + 150;
      const expired = () => performance.now() >= deadline;
      const runtime = manage(
        module.newRuntime({
          interruptHandler: expired,
          memoryLimitBytes: 16 * 1024 * 1024,
          maxStackSizeBytes: 512 * 1024,
        })
      );
      const vm = manage(runtime.newContext());
      const runner = manage(vm.evalCode(scan));
      if (runner.error) return { error: ruleErrors.unavailable };
      const input = manage(vm.newString(JSON.stringify(text)));
      const detector = manage(
        vm.evalCode(code + '\n;detect', 'rule.ts', {
          type: 'global',
          strict: true,
        })
      );
      if (detector.error || vm.typeof(detector.value) !== 'function')
        return { error: expired() ? ruleErrors.limit : ruleErrors.syntax };

      const matches: RuleSpan[] = [];
      let error: string | undefined;
      const emit = manage(
        vm.newFunction('emit', (a, b) => {
          if (matches.length >= ruleLimits.matches) {
            error = ruleErrors.limit;
            return vm.false;
          }
          const start = vm.typeof(a) === 'number' ? vm.getNumber(a) : NaN;
          const end = vm.typeof(b) === 'number' ? vm.getNumber(b) : NaN;
          if (
            !Number.isInteger(start) ||
            !Number.isInteger(end) ||
            start < 0 ||
            start >= end ||
            end > text.length ||
            splitsPair(text, start) ||
            splitsPair(text, end) ||
            /[\r\n]/.test(text.slice(start, end))
          ) {
            error = ruleErrors.range;
            return vm.false;
          }
          matches.push({ start, end });
          return vm.true;
        })
      );
      const result = manage(
        vm.callFunction(runner.value, vm.undefined, detector.value, input, emit)
      );
      if (expired()) return { error: ruleErrors.limit };
      if (error) return { error };
      if (result.error) return { error: ruleErrors.failed };
      return { matches };
    });
  };
}
