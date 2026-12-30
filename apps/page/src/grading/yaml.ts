import { isMap, isScalar, isSeq, parseAllDocuments } from 'yaml';
import type { AddValue } from './values.ts';

export function readYaml(source: string, add: AddValue) {
  function visit(node: unknown) {
    if (isMap(node)) {
      for (const item of node.items) visit(item.value);
    } else if (isSeq(node)) {
      for (const item of node.items) visit(item);
    } else if (
      isScalar(node) &&
      typeof node.value === 'string' &&
      node.range &&
      !node.tag
    ) {
      let [start, end] = node.range;
      if (node.type === 'QUOTE_SINGLE' || node.type === 'QUOTE_DOUBLE') {
        start++;
        end--;
      } else if (
        node.type === 'BLOCK_LITERAL' ||
        node.type === 'BLOCK_FOLDED'
      ) {
        if (!node.value) return;
        start = source.indexOf('\n', start) + 1;
      }
      add(start, end, node.type === 'QUOTE_DOUBLE');
    }
  }
  // Never materialize objects or expand aliases. Duplicate-key checks
  // compare every pair of keys in large maps and don't affect offsets.
  const docs = parseAllDocuments(source, {
    prettyErrors: false,
    uniqueKeys: false,
    resolveKnownTags: false,
  });
  for (const doc of docs) {
    if (!doc.errors.length) visit(doc.contents);
  }
}
