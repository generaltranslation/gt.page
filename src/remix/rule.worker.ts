import wasmLocation from '@jitl/quickjs-wasmfile-release-sync/wasm?url';
import { createRuleEngine, type RuleRequest } from './ruleEngine.ts';
import { ruleErrors } from './messages.en-US.ts';

function unavailable() {
  self.postMessage({ error: ruleErrors.unavailable });
}

void createRuleEngine(wasmLocation).then((run) => {
  self.onmessage = ({ data }: MessageEvent<RuleRequest>) => {
    try {
      self.postMessage(run(data));
    } catch {
      // Retire a broken WASM instance. Never forward an exception to chat.
      unavailable();
    }
  };
  self.postMessage({ ready: true });
}, unavailable);
