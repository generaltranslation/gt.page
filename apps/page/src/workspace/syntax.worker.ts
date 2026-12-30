import wasm from 'shiki/onig.wasm?url';
import type { CodeBlock } from '../editor/codeBlocks.ts';
import { createSyntaxHighlighter } from './syntax.ts';

const highlight = createSyntaxHighlighter(() => fetch(wasm));

self.onmessage = ({ data }: MessageEvent<CodeBlock[]>) => {
  void highlight(data).then(
    (tokens) => self.postMessage(tokens),
    // The engine caches its initialization promise, including failures.
    () => self.postMessage(null)
  );
};
