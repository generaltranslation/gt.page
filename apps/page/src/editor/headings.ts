import type { EditorView } from 'prosemirror-view';
import { revealJsx } from './reveal.ts';

// Docs can set an id at the end of a heading, as in Install [#setup],
// {#setup} or {/* #setup */}.
const customId = /[[{](?:\/\*\s*)?#([^\s\]}*]+)[^\]}]*[\]}]\s*$/;

// Use the same ids as GitHub, including -1 and -2 for repeated headings.
function headingId(title: string) {
  return (
    customId.exec(title)?.[1] ??
    title
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '')
      .replaceAll(' ', '-')
  );
}

export function headingIndex(titles: readonly string[], hash: string) {
  let id = hash.replace(/^#/, '');
  try {
    id = decodeURIComponent(id);
  } catch {
    // Compare malformed escapes as written.
  }
  const seen = new Map<string, number>();
  return titles.findIndex((title) => {
    const base = headingId(title);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return id !== '' && id === (count ? base + '-' + count : base);
  });
}

function headings(view: EditorView) {
  return Array.from(view.dom.querySelectorAll('h1,h2,h3,h4,h5,h6'));
}

export function findHeading(view: EditorView, hash: string) {
  const list = headings(view);
  return list[
    headingIndex(
      list.map((el) => el.textContent),
      hash
    )
  ];
}

export function scrollToHeading(target: Element) {
  revealJsx(target);
  target.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

export function jumpToHeading(view: EditorView, index: number) {
  const target = headings(view)[index];
  if (target) scrollToHeading(target);
}
