import type {
  CodeBlock,
  CodeToken,
  HighlightCode,
} from '../editor/codeBlocks.ts';

let worker: Worker | undefined;
let queue: Promise<unknown> = Promise.resolve();

// Share loaded grammars across documents and the sandbox. Keep at most one
// outstanding message so a failed worker cannot strand subsequent requests.
function tokenize(blocks: CodeBlock[]) {
  const current = (worker ??= new Worker(
    new URL('./syntax.worker.ts', import.meta.url),
    { type: 'module' }
  ));
  return new Promise<CodeToken[][]>((resolve) => {
    const timeout = setTimeout(reset, 10_000);
    function finish(tokens: CodeToken[][]) {
      clearTimeout(timeout);
      current.onmessage = current.onerror = current.onmessageerror = null;
      resolve(tokens);
    }
    function reset() {
      current.terminate();
      worker = undefined;
      finish([]);
    }
    current.onerror = current.onmessageerror = reset;
    current.onmessage = ({ data }: MessageEvent<CodeToken[][] | null>) => {
      if (data) finish(data);
      else reset();
    };
    current.postMessage(blocks);
  });
}

export const highlightCode: HighlightCode = (blocks) => {
  const result = queue.then(() => tokenize(blocks)).catch(() => []);
  queue = result;
  return result;
};
