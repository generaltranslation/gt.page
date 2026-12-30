export function markdownFile(name: string) {
  return /\.(mdx?|markdown)$/i.test(name);
}

// A web import is anonymous. Keep only the public path, never credentials,
// tracking parameters, fragments or gt.page's own query flags.
export function markdownAddress(input: string) {
  const text = input.trim();
  if (text.length > 4096 || /[\s\p{Cc}<>"\\]/u.test(text)) return;
  const match = /^(?:https:\/\/)?([^/?#@]+)(\/[^?#]*)?(?:[?#].*)?$/i.exec(text);
  if (!match?.[1]) return;
  // A filename on its own isn't a URL. An explicit URL can use a .md domain.
  if (!match[2] && !/^https:/i.test(text) && markdownFile(match[1])) return;
  const origin = URL.parse('https://' + match[1]);
  if (
    !origin ||
    !/^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z][a-z\d-]+$/i.test(
      origin.hostname
    ) ||
    /^(?:github\.com|raw\.githubusercontent\.com|docs\.google\.com)(?:\.|$)/.test(
      origin.hostname
    )
  )
    return;

  const path = (match[2] ?? '').replace(/\/+$/, '');
  try {
    const parts = path.slice(1).split('/').map(decodeURIComponent);
    if (
      parts.some(
        (part) => part === '.' || part === '..' || /[\\/\p{Cc}]/u.test(part)
      )
    )
      return;
    const name = parts.at(-1) || 'index';
    origin.pathname = path;
    return { url: origin.href, name, direct: markdownFile(name) };
  } catch {
    // Malformed percent encoding.
    return;
  }
}
