import { createAnalyzer } from './analyze.ts';
import type { GradeRequest } from './document.ts';
import { valueRanges, type DataBlock } from './values.ts';

async function extract(blocks: DataBlock[]) {
  const yaml = blocks.some(({ format }) => format === 'yaml')
    ? await import('./yaml.ts').catch(() => undefined)
    : undefined;
  self.postMessage(blocks.map((block) => valueRanges(block, yaml?.readYaml)));
}

const analyzer = createAnalyzer((reply) => self.postMessage(reply));
self.onmessage = ({
  data,
}: MessageEvent<GradeRequest | { blocks: DataBlock[] }>) => {
  if ('blocks' in data) void extract(data.blocks);
  else analyzer.update(data);
};
