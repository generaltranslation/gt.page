import type { Node } from 'prosemirror-model';
import type { PageDocument } from './storage';
import { safeUrl, schema } from '../editor/schema.ts';

function escapeText(value: string) {
  return value
    .replace(/([\\`*_[\]<>~|])/g, '\\$1')
    .replace(/&(?=#?\w+;)/g, '&amp;')
    .replace(
      /^( {0,3})(\d{1,9}[.)]|[-+#=])(?=\s|$|[-+#=])/gm,
      (_, space, marker) =>
        space + marker.slice(0, -1) + '\\' + marker.slice(-1)
    );
}

function ticks(value: string, minimum: number) {
  let length = minimum;
  for (const run of value.matchAll(/`+/g))
    length = Math.max(length, run[0].length + 1);
  return '`'.repeat(length);
}

function codeSpan(text: string) {
  const delimiter = ticks(text, 1);
  const pad =
    /^`|`$/.test(text) || (/^ .* $/.test(text) && text.trim()) ? ' ' : '';
  return delimiter + pad + text + pad + delimiter;
}

function destination(url: string) {
  return url.replace(/[\\()<>\s"]/g, (c) =>
    c === '(' ? '%28' : c === ')' ? '%29' : encodeURIComponent(c)
  );
}

// A single link or emphasis span can extend across several differently styled text nodes.
function inline(nodes: readonly Node[], depth = 0): string {
  let result = '';
  for (let i = 0; i < nodes.length;) {
    const node = nodes[i]!; // The loop bounds i within ProseMirror's dense child list.
    const mark = node.marks[depth];
    if (!mark) {
      result +=
        node.type.name === 'hard_break' ? '  \n' : escapeText(node.textContent);
      i++;
      continue;
    }
    let end = i + 1;
    while (nodes[end]?.marks[depth]?.eq(mark)) end++;
    const span = nodes.slice(i, end);
    i = end;
    if (mark.type.name === 'code') {
      result += codeSpan(span.map((n) => n.textContent).join(''));
      continue;
    }
    const value = inline(span, depth + 1);
    switch (mark.type.name) {
      case 'link':
        result += safeUrl(mark.attrs.href)
          ? '[' + value + '](' + destination(mark.attrs.href) + ')'
          : value;
        break;
      case 'underline':
        result += '<u>' + value + '</u>';
        break;
      case 'font_size':
        result +=
          '<span style="font-size: ' +
          mark.attrs.pt +
          'pt">' +
          value +
          '</span>';
        break;
      default: {
        const marker =
          mark.type.name === 'strong'
            ? '**'
            : mark.type.name === 'strike'
              ? '~~'
              : '*';
        // Markdown emphasis delimiters must touch the text.
        const trimmed = value.trim();
        result += trimmed
          ? value.replace(trimmed, () => marker + trimmed + marker)
          : value;
      }
    }
  }
  return result;
}

export async function markdown(
  doc: PageDocument,
  landscapeUri: () => Promise<string>
) {
  const images = new Map<string, string>();
  function block(node: Node): string {
    const children = node.children;
    switch (node.type.name) {
      case 'title':
        return '# ' + inline(children);
      case 'heading':
        return '#'.repeat(node.attrs.level) + ' ' + inline(children);
      case 'paragraph':
        return inline(children);
      case 'horizontal_rule':
        return '---';
      case 'code_block': {
        const fence = ticks(node.textContent, 3);
        return fence + '\n' + node.textContent + '\n' + fence;
      }
      case 'blockquote':
        return children
          .map(block)
          .join('\n\n')
          .split('\n')
          .map((line) => (line ? '> ' + line : '>'))
          .join('\n');
      case 'ordered_list':
      case 'bullet_list':
        return children
          .map((item, index) => {
            const marker =
              node.type.name === 'ordered_list'
                ? String(node.attrs.order + index) + '. '
                : '- ';
            const indent = ' '.repeat(marker.length);
            const lines = item.children.map(block).join('\n\n').split('\n');
            return lines
              .map((line, i) =>
                i === 0 ? marker + line : line ? indent + line : ''
              )
              .join('\n');
          })
          .join('\n');
      case 'image': {
        const { src, alt } = node.attrs;
        const label = escapeText((alt ?? '').replace(/[\r\n]+/g, ' '));
        if (!safeUrl(src, true)) return label;
        if (!images.has(src)) images.set(src, 'image-' + (images.size + 1));
        return '![' + label + '][' + images.get(src) + ']';
      }
      default:
        return children.map(block).join('\n\n');
    }
  }

  const parts = [block(schema.nodeFromJSON(doc.content))];
  // Keep embedded image data out of the prose, even for the bundled sample artwork.
  for (const [src, key] of images) {
    const uri = src === '/landscape.svg' ? await landscapeUri() : src;
    parts.push('[' + key + ']: ' + destination(uri));
  }
  return parts.join('\n\n') + '\n';
}
