import { analyze } from './analyze.ts';
import type { Request } from './document.ts';

self.onmessage = ({ data }: MessageEvent<Request>) =>
  self.postMessage(analyze(data));
