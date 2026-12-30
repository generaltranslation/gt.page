import type { Node } from 'prosemirror-model';
import { NodeSelection, type EditorState } from 'prosemirror-state';
import type { EditorView, NodeViewConstructor } from 'prosemirror-view';
import { loadMarkdown } from './clipboard.ts';
import { editorErrors } from './errors.ts';
import { externalChange } from './linked.ts';
import { schema } from './schema.ts';

export type SourceTarget = { node: Node; pos: number };
export type SourceRequest = { state: EditorState; target?: SourceTarget };

export function jsxViews(
  edit: (request: SourceRequest) => void,
  markdownUrl?: string
) {
  // Share one observer per editor. A page with no JSX creates none.
  let observer: IntersectionObserver | undefined;
  const waiting = new WeakMap<Element, () => void>();
  const create: NodeViewConstructor = (node, view, getPos) => {
    const tag = node.isInline ? 'span' : 'div';
    const dom = document.createElement(tag);
    const bar = document.createElement(tag);
    const content = document.createElement(tag);
    dom.className = node.isInline ? 'jsx-inline' : 'jsx-block';
    bar.className = 'jsx-controls';
    bar.contentEditable = 'false';
    content.className = 'jsx-body';
    dom.append(bar, content);

    let mounted:
      | ReturnType<typeof import('./MdxControls').mountControls>
      | undefined;
    let destroyed = false;
    observer ??= new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting) continue;
          observer?.unobserve(target);
          waiting.get(target)?.();
          waiting.delete(target);
        }
      },
      { rootMargin: '400px' }
    );
    waiting.set(dom, () => {
      // Generic views need no parser, even when opening a saved MDX file.
      const tools =
        node.attrs.name === 'Tabs'
          ? import('./mdxTabs.ts').catch(() => undefined)
          : undefined;
      const docs =
        !node.isInline &&
        /^(?:Callout|Accordions?|Cards?|Files?|Folder|Video)$/.test(
          node.attrs.name
        )
          ? import('./MdxDocControls').catch(() => undefined)
          : undefined;
      void Promise.all([import('./MdxControls'), tools, docs])
        .then(([{ mountControls }, tools, docs]) => {
          if (!destroyed)
            mounted = mountControls(
              {
                view,
                getPos,
                dom,
                bar,
                content,
                edit,
                tools,
                docs,
                markdownUrl,
              },
              node
            );
        })
        .catch(() => {
          if (!destroyed) bar.textContent = editorErrors.mdxLoad;
        });
    });
    observer.observe(dom);

    return {
      dom,
      contentDOM: content,
      update(next) {
        if (next.type !== node.type || next.attrs.name !== node.attrs.name)
          return false;
        if (node !== next) mounted?.update(next);
        node = next;
        return true;
      },
      stopEvent(event) {
        // Keep document undo and redo available on focused tab buttons.
        if (
          event instanceof KeyboardEvent &&
          (event.metaKey || event.ctrlKey) &&
          /^[zy]$/i.test(event.key) &&
          event.target instanceof HTMLButtonElement
        )
          return false;
        return (
          bar.contains(event.target as globalThis.Node) &&
          !event.type.startsWith('drag')
        );
      },
      ignoreMutation(mutation) {
        if (mutation.type === 'selection') return false;
        return mutation.target === dom || bar.contains(mutation.target);
      },
      destroy() {
        destroyed = true;
        observer?.unobserve(dom);
        waiting.delete(dom);
        mounted?.destroy();
      },
    };
  };
  return { mdx_component: create, mdx_span: create };
}

// Existing drafts can have JSX saved as literal source. Upgrade only the
// mounted editor, leaving storage and undo history alone until the next edit.
export function upgradeDraft(view: EditorView) {
  const { doc } = view.state;
  if (doc.attrs.format !== 'mdx') return;
  function legacy(node: Node): boolean {
    if (node.type === schema.nodes.mdx_block)
      return !node.attrs.html && node.textContent.trimStart().startsWith('<');
    if (node.isText) {
      const mark = schema.marks.mdx_inline.isInSet(node.marks);
      return !!mark && !mark.attrs.html && node.textContent.startsWith('<');
    }
    if (
      node.type === schema.nodes.mdx_component ||
      node.type === schema.nodes.mdx_span
    )
      return false;
    return node.children.some(legacy);
  }
  if (!legacy(doc)) return;
  void loadMarkdown()
    .then(({ upgradeJsx }) => {
      if (view.isDestroyed || view.state.doc !== doc) return;
      const next = upgradeJsx(doc);
      if (next !== doc) {
        const tr = view.state.tr.replaceWith(0, doc.content.size, next.content);
        view.dispatch(
          tr.setMeta(externalChange, true).setMeta('addToHistory', false)
        );
      }
    })
    .catch(() => {
      /* The original source stays editable offline. */
    });
}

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

export function jsxKey(
  view: EditorView,
  event: KeyboardEvent,
  edit: (request: SourceRequest) => void
) {
  if (event.isComposing || !view.editable) return false;
  const { state } = view;
  const { $from, empty } = state.selection;
  const parent = $from.parent;
  if (event.key === 'Escape') {
    for (let depth = $from.depth; depth > 0; depth--) {
      const node = $from.node(depth);
      if (
        node.type !== schema.nodes.mdx_component &&
        node.type !== schema.nodes.mdx_span
      )
        continue;
      if (
        depth > 1 &&
        $from.node(depth - 1).attrs.name === 'Tabs' &&
        ['Tab', 'Tabs.Tab', 'TabItem'].includes(node.attrs.name)
      )
        depth--;
      view.dispatch(
        state.tr.setSelection(
          NodeSelection.create(state.doc, $from.before(depth))
        )
      );
      return true;
    }
  }
  if (
    event.key !== 'Enter' ||
    event.shiftKey ||
    !empty ||
    $from.parentOffset !== parent.content.size ||
    (parent.type !== schema.nodes.paragraph &&
      parent.type !== schema.nodes.mdx_block) ||
    !/^(?:\/(?:tabs|jsx)|<[A-Z>][\s\S]*>)$/.test(parent.textContent.trim())
  )
    return false;
  const target = { node: parent, pos: $from.before() };
  void import('./mdxEdit.ts')
    .then(({ renderLine }) => {
      if (
        view.isDestroyed ||
        view.state.doc !== state.doc ||
        !view.state.selection.eq(state.selection)
      )
        return;
      if (!renderLine(view, target)) edit({ state, target });
    })
    .catch(() => {
      if (!view.isDestroyed) edit({ state, target });
    });
  return true;
}
