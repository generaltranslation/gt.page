// Recognize a source address independently of the providers that can open it.
// Keep path escapes intact until the provider validates individual segments.
export function sourceUrl(pathname: string, search = '') {
  if (!pathname.startsWith('/')) return;
  let value = pathname.slice(1);
  if (/^https%3a%2f%2f/i.test(value) && !value.includes('/')) {
    try {
      value = decodeURIComponent(value).split('#', 1)[0]!;
    } catch {
      return;
    }
    // Keep document selectors, never promote embedded flags to app options.
    const query = value.indexOf('?');
    if (query >= 0) {
      const params = new URLSearchParams(search);
      const embedded = new URLSearchParams(value.slice(query));
      for (const tab of embedded.getAll('tab')) params.append('tab', tab);
      search = params.size ? '?' + params : '';
      value = value.slice(0, query);
    }
  }
  // Some servers reduce https:// to https:/ before the request reaches us.
  const match = /^https:\/{1,2}([^/].*)$/i.exec(value);
  if (match) return 'https://' + match[1] + search;
  if (/^(?:[\w-]+\.)+[a-z]{2,}\//i.test(value))
    return 'https://' + value + search;
}
