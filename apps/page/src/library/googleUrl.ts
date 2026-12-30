export type GoogleFile = { url: string; id: string; tab?: string };

export function googleUrl(id: string, tab?: string) {
  return (
    'https://docs.google.com/document/d/' +
    encodeURIComponent(id) +
    '/edit' +
    (tab ? '?tab=' + encodeURIComponent(tab) : '')
  );
}

export function googleFile(input: string): GoogleFile | undefined {
  // Inspect the path before URL parsing can normalize dot segments or
  // backslashes. An account index in a copied link is local to one browser.
  const match =
    /^(?:https:\/\/)?docs\.google\.com(\/[^\s?#]*)(?:\?([^\s#]*))?(?:#\S*)?$/i.exec(
      input.trim()
    );
  if (!match?.[1]) return;
  const id =
    /^\/document\/(?:u\/\d+\/)?d\/([\w-]+)(?:\/(?:edit|view|preview))?\/?$/.exec(
      match[1]
    )?.[1];
  if (!id) return;

  // Drop tracking and sharing parameters. Never silently change the target
  // of a malformed or ambiguous tab link to the first tab.
  const tabs = new URLSearchParams(match[2]).getAll('tab');
  const tab = tabs[0];
  if (tab === undefined) return { id, url: googleUrl(id) };
  if (tabs.length !== 1 || !/^[\w-]+(?:\.[\w-]+)*$/.test(tab)) return;
  return { id, tab, url: googleUrl(id, tab) };
}
