import type { Node } from 'prosemirror-model';
import { serializeMarkdown } from '../editor/serializeMarkdown.ts';
import { schema } from '../editor/schema.ts';
import type { PageDocument } from './storage';

function hasLandscape(node: Node): boolean {
  return node.type === schema.nodes.image
    ? node.attrs.src === '/landscape.svg'
    : node.children.some(hasLandscape);
}

export async function markdown(
  doc: PageDocument,
  landscapeUri: () => Promise<string>,
  format: 'md' | 'mdx' = 'md'
) {
  const root = schema.nodeFromJSON(doc.content);
  const uri = hasLandscape(root) ? await landscapeUri() : undefined;
  return serializeMarkdown(root, format, uri) + '\n';
}
