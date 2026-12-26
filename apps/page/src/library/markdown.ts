import type { Node } from 'prosemirror-model';
import type { PageDocument } from './storage';
import { markdownUrl, safeUrl, schema } from '../editor/schema.ts';

function escapeText(value: string, mdx: boolean) {
  const escaped = value
    .replace(/([\\`*_[\]<>~|])/g, '\\$1')
    .replace(/&(?=#?\w+;)/g, '&amp;')
    .replace(
      /^( {0,3})(\d{1,9}[.)]|[-+#=])(?=\s|$|[-+#=])/gm,
      (_, space, marker) =>
        space + marker.slice(0, -1) + '\\' + marker.slice(-1)
    );
  // Prose must not turn into expressions or module statements in MDX.
  return mdx
    ? escaped
        .replace(/[{}]/g, '\\$&')
        .replace(
          /^(?=import\s|export\s)./gm,
          (letter) => '&#' + letter.charCodeAt(0) + ';'
        )
    : escaped;
}

function delimiter(value: string, minimum: number, tilde = false) {
  let length = minimum;
  for (const run of value.matchAll(tilde ? /~+/g : /`+/g))
    length = Math.max(length, run[0].length + 1);
  return (tilde ? '~' : '`').repeat(length);
}

function codeSpan(text: string) {
  const ticks = delimiter(text, 1);
  const pad =
    /^`|`$/.test(text) || (/^ .* $/.test(text) && text.trim()) ? ' ' : '';
  return ticks + pad + text + pad + ticks;
}

function destination(url: string) {
  return url.replace(/[\\()<>\s"]/g, (c) =>
    c === '(' ? '%28' : c === ')' ? '%29' : encodeURIComponent(c)
  );
}

// GitHub READMEs often wrap badges in HTML. Keep their source for Markdown.
// MDX requires JSX comments and a closing slash on void elements.
function htmlToMdx(html: string) {
  if (html.startsWith('<!--') && html.endsWith('-->') && !html.includes('*/'))
    return '{/*' + html.slice(4, -3) + '*/}';
  // Never promote braces in Markdown HTML to JavaScript expressions.
  if (/[{}]|<script\b|\son\w+\s*=|javascript:/i.test(html))
    return escapeText(html, true).replaceAll(':', '&#58;');
  return html.replace(
    /<(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi,
    (tag) => (tag.endsWith('/>') ? tag : tag.slice(0, -1).trimEnd() + ' />')
  );
}

// A single link or emphasis span can extend across several differently styled text nodes.
function inline(nodes: readonly Node[], mdx: boolean, depth = 0): string {
  let result = '';
  for (let i = 0; i < nodes.length;) {
    const node = nodes[i]!; // The loop bounds i within ProseMirror's dense child list.
    const mark = node.marks[depth];
    if (!mark) {
      result +=
        node.type.name === 'hard_break'
          ? '  \n'
          : escapeText(node.textContent, mdx);
      i++;
      continue;
    }
    let end = i + 1;
    while (nodes[end]?.marks[depth]?.eq(mark)) end++;
    const span = nodes.slice(i, end);
    i = end;
    if (mark.type.name === 'code' || mark.type.name === 'mdx_inline') {
      const text = span.map((n) => n.textContent).join('');
      result +=
        mark.type.name === 'code'
          ? codeSpan(text)
          : mdx && mark.attrs.html
            ? htmlToMdx(text)
            : text;
      continue;
    }
    const value = inline(span, mdx, depth + 1);
    switch (mark.type.name) {
      case 'link': {
        const { href, title } = mark.attrs;
        const suffix = title
          ? ' "' + title.replace(/["\\]/g, '\\$&') + '"'
          : '';
        result += markdownUrl(href)
          ? '[' + value + '](' + destination(href) + suffix + ')'
          : value;
        break;
      }
      case 'underline':
        result += '<u>' + value + '</u>';
        break;
      case 'font_size':
        result += mdx
          ? '<span style={{fontSize: "' +
            mark.attrs.pt +
            'pt"}}>' +
            value +
            '</span>'
          : '<span style="font-size: ' +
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
  landscapeUri: () => Promise<string>,
  format: 'md' | 'mdx' = 'md'
) {
  const mdx = format === 'mdx';
  const images = new Map<string, string>();
  function block(node: Node): string {
    const children = node.children;
    switch (node.type.name) {
      case 'title':
        return '# ' + inline(children, mdx);
      case 'heading':
        return '#'.repeat(node.attrs.level) + ' ' + inline(children, mdx);
      case 'paragraph':
        return inline(children, mdx);
      case 'horizontal_rule':
        return '---';
      case 'mdx_block':
        return mdx && node.attrs.html
          ? htmlToMdx(node.textContent)
          : node.textContent;
      case 'code_block': {
        const info = node.attrs.info.replace(/[\r\n]/g, ' ');
        const fence = delimiter(node.textContent, 3, info.includes('`'));
        return fence + info + '\n' + node.textContent + '\n' + fence;
      }
      case 'blockquote':
        return (
          children
            .map(block)
            .join('\n\n')
            // GitHub alert labels are syntax only at the start of a quote.
            .replace(
              /^\\\[(!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION))\\\](?=\n|$)/i,
              '[$1]'
            )
            .split('\n')
            .map((line) => (line ? '> ' + line : '>'))
            .join('\n')
        );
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
        const label = escapeText((alt ?? '').replace(/[\r\n]+/g, ' '), mdx);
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
