import { closeHistory } from 'prosemirror-history';
import { Selection, type EditorState } from 'prosemirror-state';
import type { Node } from 'prosemirror-model';
import { formatNumber, formatMessage } from './locale.ts';
import { attribute, tagAttributes } from './mdxProps.ts';
import { mdx } from './messages.en-US.ts';

export function tabName(number: number) {
  return formatMessage(mdx.tab, { number });
}

// Only move the tab strip. Scrolling the element into view would also
// move the document when the editor resizes or restores a selection.
type Bounds = Pick<DOMRect, 'left' | 'right'>;
export function tabScrollDelta(strip: Bounds, label: Bounds) {
  const left = label.left - strip.left;
  const right = label.right - strip.right;
  if (left < 0) return right > 0 ? 0 : left;
  return right > 0 ? Math.min(left, right) : 0;
}

type Field<T> = { from: number; to: number; name: string; value: T };
type Props = {
  items?: Field<string[]>;
  value?: Field<string>;
  label?: Field<string>;
  title?: Field<string>;
  editable: boolean;
};

const cache = new WeakMap<Node['attrs'], Props>();

function props(node: Node): Props {
  const cached = cache.get(node.attrs);
  if (cached) return cached;
  const attrs = tagAttributes(node);
  const result: Props = { editable: !!attrs };
  cache.set(node.attrs, result);
  for (const attr of attrs ?? []) {
    if (!attr) {
      result.editable = false;
      continue;
    }
    const { name, value, from, to } = attr;
    if (
      name !== 'items' &&
      name !== 'value' &&
      name !== 'label' &&
      name !== 'title'
    )
      continue;
    if (from === undefined || to === undefined || result[name]) {
      result.editable = false;
      continue;
    }
    if (name === 'items' && Array.isArray(value) && value.every(Boolean))
      result.items = { name, from, to, value };
    else if (name !== 'items' && typeof value === 'string' && value)
      result[name] = { name, from, to, value };
    else result.editable = false;
  }
  return result;
}

function labelField(panel: Props) {
  return panel.label ?? panel.title ?? panel.value;
}

export function tabs(node: Node) {
  if (
    node.type.name !== 'mdx_component' ||
    node.attrs.name !== 'Tabs' ||
    !node.attrs.close ||
    !node.childCount ||
    !node.children.every(
      (child) =>
        child.type === node.type &&
        child.attrs.close &&
        ['Tab', 'Tabs.Tab', 'TabItem'].includes(child.attrs.name)
    )
  )
    return;
  const { items, editable } = props(node);
  const panels = node.children.map(props);
  const labels = panels.map(
    (panel, i) =>
      items?.value[i] || labelField(panel)?.value || formatNumber(i + 1)
  );
  return {
    labels,
    editable:
      editable &&
      (!items || items.value.length === panels.length) &&
      panels.every((panel) => panel.editable),
  };
}

function update(node: Node, labels: string[], children: Node[]) {
  const { items } = props(node);
  let open = node.attrs.open;
  if (items) {
    const value = labels.map((label) => JSON.stringify(label)).join(', ');
    open =
      open.slice(0, items.from) +
      'items={[' +
      value +
      ']}' +
      open.slice(items.to);
  }
  return node.type.create({ ...node.attrs, open }, children);
}

function valid(labels: string[], label: string) {
  return !!label.trim() && !/[\p{Cc}]/u.test(label) && !labels.includes(label);
}

export function renameTab(node: Node, index: number, label: string) {
  const group = tabs(node);
  if (!group?.editable || !valid(group.labels, label)) return;
  const panel = node.children[index];
  if (!panel) return;
  const field = labelField(props(panel));
  const children = [...node.children];
  const { open } = panel.attrs;
  let tag = open;
  // In tabs with separate display labels and identifiers, keep identifiers stable.
  if (field && field.value === group.labels[index]) {
    tag =
      open.slice(0, field.from) +
      attribute(field.name, label) +
      open.slice(field.to);
  } else if (!field && !props(node).items) {
    tag = open.slice(0, -1) + ' ' + attribute('value', label) + '>';
  }
  if (tag !== open)
    children[index] = panel.type.create(
      { ...panel.attrs, open: tag },
      panel.content
    );
  group.labels[index] = label;
  return update(node, group.labels, children);
}

export function addTab(node: Node, label: string) {
  const group = tabs(node);
  if (!group?.editable || !valid(group.labels, label)) return;
  const first = node.child(0);
  const { name } = first.attrs;
  const panel = props(first);
  const field = labelField(panel);
  let fields = '';
  if (field) fields += ' ' + attribute(field.name, label);
  if ((panel.value && field !== panel.value) || (!field && !props(node).items))
    fields += ' ' + attribute('value', label);
  const child = node.type.create(
    {
      name,
      open: '<' + name + fields + '>',
      close: '</' + name + '>',
      compact: first.attrs.compact,
      indented: first.attrs.indented,
    },
    node.type.schema.node('paragraph')
  );
  return update(node, [...group.labels, label], [...node.children, child]);
}

export function removeTab(node: Node, index: number) {
  const group = tabs(node);
  if (!group?.editable || !node.children[index] || node.childCount === 1)
    return;
  return update(
    node,
    group.labels.toSpliced(index, 1),
    node.children.toSpliced(index, 1)
  );
}

// Remove just the panel so ProseMirror maps the caret through the edit when
// the writer closes a background tab. Update its items prop in the same undo step.
export function removeTabTransaction(
  state: EditorState,
  pos: number,
  index: number,
  active: number
) {
  const node = state.doc.nodeAt(pos);
  if (!node) return;
  const next = removeTab(node, index);
  if (!next) return;
  const from = node.children
    .slice(0, index)
    .reduce((p, child) => p + child.nodeSize, pos + 1);
  const tr = closeHistory(state.tr).delete(
    from,
    from + node.child(index).nodeSize
  );
  if (node.attrs.open !== next.attrs.open)
    tr.setNodeMarkup(pos, undefined, next.attrs);
  const selected =
    index < active ? active - 1 : Math.min(active, next.childCount - 1);
  if (index === active) {
    const start =
      selected === index ? from : from - next.child(selected).nodeSize;
    tr.setSelection(Selection.near(tr.doc.resolve(start + 1)));
  }
  return { tr, active: selected };
}
