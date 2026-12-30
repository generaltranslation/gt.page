import type { Node } from 'prosemirror-model';
import { markdownUrl, safeUrl } from './schema.ts';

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

function jsx(node: Node, content: string): string {
  const { open, close, name } = node.attrs;
  // An edit can introduce content into a formerly self-closing element.
  if (!close && content)
    return open.replace(/\s*\/>$/, '>') + content + '</' + name + '>';
  return open + content + close;
}

// A single link or emphasis span can extend across several differently styled text nodes.
function inline(nodes: readonly Node[], mdx: boolean, depth = 0): string {
  let result = '';
  for (let i = 0; i < nodes.length;) {
    const node = nodes[i]!; // The loop bounds i within ProseMirror's dense child list.
    const mark = node.marks[depth];
    if (!mark) {
      if (node.type.name === 'mdx_span')
        result += jsx(node, inline(node.children, mdx));
      else if (node.type.name === 'hard_break') result += '  \n';
      else result += escapeText(node.textContent, mdx);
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

// Both the editor's source view and the downloader use the same escaping
// and formatting. A component's source excludes marks on its outer wrapper.
export function serializeMarkdown(
  root: Node,
  format: 'md' | 'mdx' | 'source' = 'mdx',
  landscapeUri = '/landscape.svg'
) {
  const mdx = format !== 'md';
  const images = new Map<string, string>();
  function component(node: Node, indent: string): string {
    const { compact, indented } = node.attrs;
    const first = node.firstChild;
    // Promote compact JSX to flow syntax if the writer adds another block.
    if (compact && node.childCount === 1 && first?.type.name === 'paragraph')
      return indent + jsx(node, inline(first.children, mdx));
    const prefix = indented ? indent + '  ' : indent;
    const body = node.children
      .map((child) => {
        // Only indent the first line of raw tags and expressions. Subsequent
        // lines can include whitespace inside template strings and attributes.
        if (child.type.name === 'mdx_component')
          return component(child, prefix);
        const source = block(child);
        if (child.type.name === 'mdx_block') return prefix + source;
        return prefix ? source.replace(/^(?=.)/gm, prefix) : source;
      })
      .join('\n\n');
    const space = indented ? '\n' : '\n\n';
    const content = body
      ? space + body + space + indent
      : node.attrs.close
        ? '\n\n' + indent
        : '';
    return indent + jsx(node, content);
  }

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
      case 'mdx_span':
        return jsx(node, inline(children, mdx));
      case 'mdx_component':
        return component(node, '');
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
        if (format === 'source')
          return '![' + label + '](' + destination(src) + ')';
        if (!images.has(src)) images.set(src, 'image-' + (images.size + 1));
        return '![' + label + '][' + images.get(src) + ']';
      }
      default:
        return children.map(block).join('\n\n');
    }
  }

  const parts = [block(root)];
  // Keep embedded image data out of the prose, even for the bundled sample artwork.
  for (const [src, key] of images) {
    const uri = src === '/landscape.svg' ? landscapeUri : src;
    parts.push('[' + key + ']: ' + destination(uri));
  }
  return parts.join('\n\n');
}
