import { closeHistory } from 'prosemirror-history';
import { Plugin } from 'prosemirror-state';
import { schema } from './schema.ts';

const domain = /^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,63}$/i;

// Recognize a complete address, never a URL embedded in a larger string.
export function autoLinkHref(text: string): string | undefined {
  if (/[\s\p{Cc}<>"\\]/u.test(text)) return;
  const email = /^(?:mailto:)?[\w+%-]+(?:\.[\w+%-]+)*@([\w.-]+)$/i.exec(text);
  if (email && domain.test(email[1]!))
    return /^mailto:/i.test(text) ? text : 'mailto:' + text;

  const explicit = /^https?:\/\//i.test(text);
  if (!explicit) {
    const host = text.split(/[/:?#]/, 1)[0]!;
    if (!domain.test(host) || /\.(?:mdx?|markdown)$/i.test(host)) return;
  }
  const href = explicit ? text : 'https://' + text;
  const url = URL.parse(href);
  if (
    url &&
    !url.username &&
    !url.password &&
    /^(?:[a-z\d.-]+|\[[a-f\d:]+\])$/i.test(url.hostname)
  )
    return href;
}

function addressBefore(text: string) {
  let start = text.length;
  while (start && !/\s/.test(text[start - 1]!)) start--;
  while (start < text.length && /[<([{“‘"']/.test(text[start]!)) start++;
  // Leave sentence punctuation outside the mark, keeping balanced parentheses
  // in destinations such as https://example.org/wiki/Name_(film).
  let end = text.length;
  const token = text.slice(start);
  let extra = token.split(/[)\]}]/).length - token.split(/[([{]/).length;
  while (end > start) {
    const last = text[end - 1]!;
    if (/[)\]}]/.test(last) && extra > 0) extra--;
    else if (!/[.,!?:;>"'”’…]/.test(last)) break;
    end--;
  }
  const href = autoLinkHref(text.slice(start, end));
  if (href) return { start, end, href };
}

export function autoLink() {
  return new Plugin({
    appendTransaction([change], before, after) {
      // Ordinary typing and block splits have no metadata. Never reinterpret
      // pasted text, composition, history or changes from a connected document.
      if (
        !change?.isGeneric ||
        !change.docChanged ||
        !before.selection.empty ||
        !after.selection.empty
      )
        return;
      const { $from } = after.selection;
      const previous = before.selection.from;
      if (
        $from.pos <= previous ||
        change.mapping.map(previous) !== $from.pos ||
        change.mapping.map(previous, -1) !== previous
      )
        return;

      // Enter starts a fresh paragraph or list item. Space ends the token
      // immediately before the new caret, even if the DOM batched text input.
      if ($from.parentOffset && !/\s$/.test($from.nodeBefore?.text ?? ''))
        return;
      const pos = after.doc.resolve(
        $from.parentOffset ? $from.pos - 1 : previous
      );
      const { link, code, mdx_inline } = schema.marks;
      if (!pos.parent.type.allowsMarkType(link)) return;
      const match = addressBefore(
        pos.parent.textBetween(0, pos.parentOffset, '', '\n')
      );
      if (!match) return;
      const from = pos.start() + match.start;
      const to = pos.start() + match.end;
      if (
        [link, code, mdx_inline].some((mark) =>
          after.doc.rangeHasMark(from, to, mark)
        )
      )
        return;

      // Undo should remove the automatic formatting without erasing the URL.
      return closeHistory(
        after.tr
          .addMark(from, to, link.create({ href: match.href }))
          .setStoredMarks(after.storedMarks)
      );
    },
  });
}
