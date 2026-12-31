// A history, outline or writing-note jump can land in a hidden panel.
export function revealJsx(target: globalThis.Node) {
  let element = target instanceof Element ? target : target.parentElement;
  while (element) {
    const panel: Element | null = element.closest(
      '[role="tabpanel"][hidden], [data-jsx-collapsed]'
    );
    if (!panel) break;
    panel.dispatchEvent(new Event('jsx-reveal', { bubbles: true }));
    element = panel.parentElement;
  }
}
