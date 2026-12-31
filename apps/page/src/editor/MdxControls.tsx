import { useId, useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  CodeXml,
  Ellipsis,
  GripVertical,
  PenLine,
  Plus,
  Trash2,
} from 'lucide-react';
import { closeHistory } from 'prosemirror-history';
import type { Node } from 'prosemirror-model';
import { NodeSelection, Selection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { Dropdown } from './Surfaces';
import { editorErrors } from './errors.ts';
import type { SourceRequest } from './jsxView.ts';
import { formatMessage } from './locale.ts';
import { editor, mdx } from './messages.en-US.ts';
import type { OpenFile } from './links.ts';
import './mdx.css';

type Context = {
  view: EditorView;
  getPos: () => number | undefined;
  dom: HTMLElement;
  bar: HTMLElement;
  content: HTMLElement;
  tools?: typeof import('./mdxTabs.ts');
  docs?: typeof import('./MdxDocControls');
  markdownUrl?: string;
  onOpenLink?: OpenFile;
  edit: (request: SourceRequest) => void;
};

// ProseMirror owns the child DOM (including hidden panels). React owns only
// the controls, so edits and selections use the document's normal history.
export function mountControls(context: Context, node: Node) {
  const root = createRoot(context.bar);
  function update(next: Node) {
    root.render(<Controls {...context} node={next} />);
  }
  update(node);
  return {
    update,
    destroy() {
      queueMicrotask(() => root.unmount());
    },
  };
}

function Controls({
  node,
  view,
  getPos,
  edit,
  dom,
  content,
  bar,
  tools,
  docs,
  markdownUrl,
  onOpenLink,
}: Context & { node: Node }) {
  const id = useId();
  const group = tools?.tabs(node);
  function selectedPanel() {
    if (!group) return;
    const { $head } = view.state.selection;
    for (let depth = $head.depth; depth > 0; depth--) {
      if ($head.node(depth) === node && $head.before(depth) === getPos())
        return $head.index(depth);
    }
  }

  const [index, setIndex] = useState(() => selectedPanel() ?? 0);
  const [count, setCount] = useState(node.childCount);
  const [editing, setEditing] = useState<'label' | 'description'>();
  const active = Math.min(index, node.childCount - 1);
  const activeLabel = group?.labels[active];
  const isTabs = !!group;
  const canRemove = group?.editable && node.childCount > 1;

  // Undo can restore a panel before the active one. Follow the caret when
  // the number of panels changes, preserving manual tab switches otherwise.
  if (isTabs && count !== node.childCount) {
    setCount(node.childCount);
    setIndex(selectedPanel() ?? active);
  }

  // Keep the active tab in view when the editor or its side panels resize.
  useLayoutEffect(() => {
    if (!isTabs) return;
    const observer = new ResizeObserver(() => revealTab(bar, tools));
    observer.observe(bar);
    return () => observer.disconnect();
  }, [bar, isTabs, tools]);

  useLayoutEffect(() => {
    if (isTabs) revealTab(bar, tools);
  }, [bar, tools, isTabs, active, editing, node.childCount, activeLabel]);

  useLayoutEffect(() => {
    dom.classList.toggle('jsx-tabs', isTabs);
    if (!isTabs) return;
    if (bar.querySelector('[role="tab"]:focus'))
      bar
        .querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')
        ?.focus();
    const panels = Array.from(content.children);
    const reveal = (event: Event) => {
      const i = panels.indexOf(event.target as Element);
      if (i >= 0) {
        // Reveal synchronously before the caller measures the selection.
        panels[active]?.setAttribute('hidden', '');
        panels[i]?.removeAttribute('hidden');
        setIndex(i);
      }
    };
    content.addEventListener('jsx-reveal', reveal);
    panels.forEach((panel, i) => {
      panel.toggleAttribute('hidden', i !== active);
      panel.setAttribute('role', 'tabpanel');
      panel.id = id + '-panel-' + i;
      panel.setAttribute('aria-labelledby', id + '-tab-' + i);
    });
    return () => {
      content.removeEventListener('jsx-reveal', reveal);
      for (const panel of panels) {
        panel.removeAttribute('hidden');
        panel.removeAttribute('role');
        panel.removeAttribute('id');
        panel.removeAttribute('aria-labelledby');
      }
    };
  }, [active, bar, content, dom, id, isTabs, node.childCount]);

  function position() {
    if (view.isDestroyed) return;
    const pos = getPos();
    if (pos !== undefined && view.state.doc.nodeAt(pos) === node) return pos;
  }
  function source() {
    const pos = position();
    if (pos !== undefined) edit({ state: view.state, target: { node, pos } });
  }
  function action(command: 'select' | 'delete') {
    const pos = position();
    if (pos === undefined) return;
    const tr = closeHistory(view.state.tr);
    if (command === 'select')
      tr.setSelection(NodeSelection.create(tr.doc, pos));
    else tr.delete(pos, pos + node.nodeSize);
    view.dispatch(tr.scrollIntoView());
    view.focus();
  }

  function focusTab(i: number) {
    const tab = bar.querySelectorAll<HTMLButtonElement>('[role="tab"]')[i];
    tab?.focus({ preventScroll: true });
    revealTab(bar, tools, tab);
  }

  function remove(i: number) {
    const pos = position();
    if (pos === undefined) return;
    const change = tools?.removeTabTransaction(view.state, pos, i, active);
    if (!change) return;
    const editing = view.hasFocus();
    setEditing(undefined);
    setIndex(change.active);
    view.dispatch(change.tr);
    if (editing) view.focus();
    else focusTab(change.active);
  }

  function activate(i: number, next: Node = node) {
    const pos = position();
    if (pos === undefined) return;
    const tr = closeHistory(view.state.tr);
    if (next !== node) tr.replaceWith(pos, pos + node.nodeSize, next);
    const start = next.children
      .slice(0, i)
      .reduce((p, child) => p + child.nodeSize, pos + 2);
    tr.setSelection(Selection.near(tr.doc.resolve(start)));
    setIndex(i);
    view.dispatch(tr);
    if (next !== node) view.focus();
    else focusTab(i);
  }

  function add() {
    if (!group || !tools) return;
    const { tabName, addTab } = tools;
    let number = node.childCount + 1;
    while (group.labels.includes(tabName(number))) number++;
    const next = addTab(node, tabName(number));
    if (next) {
      activate(node.childCount, next);
      setEditing('label');
    }
  }

  const name = node.attrs.name || mdx.fragment;
  if (node.isInline)
    return (
      <button
        type='button'
        title={node.attrs.open}
        aria-label={mdx.source}
        onClick={source}
      >
        {name}
      </button>
    );
  const block = docs?.docsBlock(node, markdownUrl);
  const menu = (
    <Dropdown
      label={block?.kind === 'File' && !editing ? block.label : mdx.actions}
      className={block?.gutter ? 'jsx-gutter' : undefined}
      trigger={
        docs && block && !editing ? (
          <docs.ActionIcon block={block} />
        ) : (
          <Ellipsis size={16} />
        )
      }
      align={block?.gutter ? 'left' : 'right'}
      scrollBoundary='.scroll-page'
    >
      {(group?.editable || block?.label) && (
        <button type='button' onClick={() => setEditing('label')}>
          <PenLine />
          {group ? mdx.rename : mdx.renameItem}
        </button>
      )}
      <button type='button' onClick={source}>
        <CodeXml />
        {mdx.source}
      </button>
      <hr />
      {canRemove && activeLabel && (
        <button type='button' className='danger' onClick={() => remove(active)}>
          <Trash2 />
          <span>{formatMessage(mdx.remove, { label: activeLabel })}</span>
        </button>
      )}
      <button type='button' className='danger' onClick={() => action('delete')}>
        <Trash2 />
        {group ? mdx.deleteGroup : editor.delete}
      </button>
    </Dropdown>
  );
  if (docs && block)
    return (
      <docs.DocControls
        view={view}
        onOpenLink={onOpenLink}
        key={block.defaultOpen ? 'open' : 'closed'}
        block={block}
        dom={dom}
        editing={editing}
        editDescription={() => setEditing('description')}
        finishEdit={(value) => {
          setEditing(undefined);
          const pos = position();
          if (pos === undefined) return;
          if (editing && value && value !== block[editing]) {
            const open = docs.editItem(node, value, editing);
            if (open)
              view.dispatch(
                closeHistory(view.state.tr).setNodeAttribute(pos, 'open', open)
              );
          }
          if (value !== undefined)
            bar.querySelector<HTMLButtonElement>('.dropdown > button')?.focus();
        }}
      >
        {menu}
      </docs.DocControls>
    );
  const attributes = node.attrs.open
    .slice(1 + node.attrs.name.length)
    .replace(/\/?>$/, '')
    .trim();
  return (
    <>
      {!isTabs && (
        <button
          type='button'
          className='jsx-grip'
          draggable
          title={mdx.select}
          aria-label={mdx.select}
          onMouseDown={(event) => {
            if (event.button === 0) action('select');
          }}
          onClick={(event) => {
            if (event.detail === 0) action('select');
            else view.focus();
          }}
        >
          <GripVertical size={16} />
        </button>
      )}
      {group ? (
        <>
          <div role='tablist' aria-label={mdx.tabs}>
            {group.labels.map((label, i) =>
              editing && i === active ? (
                <input
                  key={i}
                  aria-label={mdx.label}
                  defaultValue={label}
                  ref={(input) => {
                    if (input) {
                      input.focus();
                      input.select();
                    }
                  }}
                  onChange={(e) => e.currentTarget.setCustomValidity('')}
                  onBlur={() => setEditing(undefined)}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      const input = event.currentTarget;
                      const value = input.value.trim();
                      if (value !== label) {
                        const next = tools?.renameTab(node, i, value);
                        if (!next) {
                          input.setCustomValidity(editorErrors.tabName);
                          input.reportValidity();
                          return;
                        }
                        activate(i, next);
                      }
                    } else if (event.key !== 'Escape') return;
                    setEditing(undefined);
                    view.focus();
                  }}
                />
              ) : (
                <button
                  key={i}
                  type='button'
                  role='tab'
                  aria-keyshortcuts={canRemove ? 'Delete Backspace' : undefined}
                  id={id + '-tab-' + i}
                  aria-selected={i === active}
                  aria-controls={id + '-panel-' + i}
                  tabIndex={i === active ? 0 : -1}
                  onClick={() => activate(i)}
                  onDoubleClick={() => {
                    if (group.editable) setEditing('label');
                  }}
                  onKeyDown={(event) => {
                    const n = node.childCount;
                    switch (event.key) {
                      case 'Home':
                        activate(0);
                        break;
                      case 'End':
                        activate(n - 1);
                        break;
                      case 'ArrowRight':
                        activate((i + 1) % n);
                        break;
                      case 'ArrowLeft':
                        activate((i + n - 1) % n);
                        break;
                      case 'Delete':
                      case 'Backspace':
                        if (canRemove && !event.repeat) remove(i);
                        break;
                      case 'F2':
                        if (group.editable) setEditing('label');
                        break;
                      default:
                        return;
                    }
                    event.preventDefault();
                  }}
                >
                  {label}
                </button>
              )
            )}
          </div>
          {group.editable && (
            <button
              type='button'
              className='jsx-add'
              title={mdx.add}
              aria-label={mdx.add}
              onClick={add}
            >
              <Plus size={16} />
            </button>
          )}
        </>
      ) : (
        <button
          type='button'
          className='jsx-name'
          title={node.attrs.open}
          onClick={source}
        >
          {name}
          {attributes && <span>{attributes}</span>}
        </button>
      )}
      {!isTabs && (
        <button
          type='button'
          className='jsx-code'
          title={mdx.source}
          aria-label={mdx.source}
          onClick={source}
        >
          <CodeXml size={16} />
        </button>
      )}
      {menu}
    </>
  );
}

function revealTab(
  bar: HTMLElement,
  tools: Context['tools'],
  target?: HTMLElement
) {
  const list = bar.querySelector<HTMLElement>('[role="tablist"]');
  if (!tools || !list || list.scrollWidth <= list.clientWidth) return;
  const tab =
    target ?? list.querySelector<HTMLElement>('[aria-selected="true"], input');
  if (!tab) return;
  const delta = tools.tabScrollDelta(
    list.getBoundingClientRect(),
    tab.getBoundingClientRect()
  );
  if (delta) list.scrollLeft += delta;
}
