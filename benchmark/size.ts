import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

export function measure() {
  const code = readFileSync('dist/index.js');
  return {
    jsBytes: code.length,
    gzipBytes: gzipSync(code, { level: 9 }).length,
  };
}

if (import.meta.main) process.stdout.write(JSON.stringify(measure()) + '\n');
