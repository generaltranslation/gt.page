import {
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import type { EditorView } from 'prosemirror-view';
import { Modal } from './Surfaces';
import { editorErrors } from './errors.ts';
import type { SourceRequest } from './jsxView.ts';
import { formatMessage, userMessage } from './locale.ts';
import { sourceEdit, tabsTemplate, targetSource } from './mdxEdit.ts';
import { mdx } from './messages.en-US.ts';
import { serializeMarkdown } from './serializeMarkdown.ts';

const modes = ['component', 'tabs', 'document'] as const;
type Mode = (typeof modes)[number];

// Tall enough for the source and a little more. Insert modes share a height, so
// switching between them doesn't move the buttons.
function rowsFor(source: string, least: number) {
  const lines = source
    .split('\n')
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 80)), 0);
  return Math.min(20, Math.max(least, lines + 1));
}

type Props = { request: SourceRequest; view: EditorView; close: () => void };

export function MdxSource({ request, view, close }: Props) {
  const { target, state } = request;
  const [mode, setMode] = useState<Mode>('component');
  const [drafts, setDrafts] = useState<Partial<Record<Mode, string>>>({});
  const [error, setError] = useState('');
  const editing = !!target && !target.node.isTextblock;
  const [initial] = useState(() => targetSource(target));
  const [whole, setWhole] = useState('');
  const sources = { component: initial, tabs: tabsTemplate(), document: whole };
  const original = sources[mode];
  const value = drafts[mode] ?? original;
  const dirty = modes.some(
    (item) => drafts[item] !== undefined && drafts[item] !== sources[item]
  );
  const field = useRef<HTMLTextAreaElement>(null);
  const changed = value !== original;
  // Applying an unchanged source or inserting nothing would do nothing.
  const ready = editing || mode === 'document' ? changed : value.trim() !== '';
  const title = editing
    ? formatMessage(mdx.editSource, {
        name: target.node.attrs.name || mdx.fragment,
      })
    : mode === 'document'
      ? mdx.editDocument
      : mode === 'tabs'
        ? mdx.insertTabs
        : mdx.insert;

  const sample = !editing && mode !== 'document' && !changed;
  const selectSample = useEffectEvent(() => {
    if (sample) field.current?.select();
  });
  // Start in the text, also after switching modes. Typing or pasting replaces
  // an untouched sample.
  useLayoutEffect(() => {
    field.current?.focus();
    selectSample();
  }, [mode]);

  function apply() {
    if (!ready) return;
    try {
      if (view.isDestroyed || !view.editable) return;
      view.dispatch(
        sourceEdit(view.state, request, value, mode === 'document')
      );
      close();
      requestAnimationFrame(() => {
        if (!view.isDestroyed) view.focus();
      });
    } catch (reason) {
      setError(userMessage(reason, editorErrors.mdx));
    }
  }

  return (
    <Modal
      title={title}
      command={
        editing && !value.trim()
          ? mdx.delete
          : editing || mode === 'document'
            ? mdx.apply
            : title
      }
      labels={
        editing
          ? [mdx.apply, mdx.delete]
          : [mdx.insert, mdx.insertTabs, mdx.apply]
      }
      size='large'
      className='jsx-source'
      error={error}
      invalid
      disabled={!ready}
      dirty={dirty}
      onClose={close}
      onSubmit={apply}
    >
      {!editing && (
        <div className='jsx-modes'>
          {modes.map((choice) => (
            <button
              key={choice}
              type='button'
              aria-pressed={mode === choice}
              onClick={() => {
                if (choice === 'document' && !whole)
                  setWhole(serializeMarkdown(state.doc, 'source'));
                setMode(choice);
                setError('');
              }}
            >
              {mdx[choice]}
            </button>
          ))}
        </div>
      )}
      <textarea
        key={mode}
        ref={field}
        style={
          { '--rows': rowsFor(original, editing ? 6 : 10) } as CSSProperties
        }
        aria-label={mdx.code}
        spellCheck={false}
        autoCapitalize='off'
        autoCorrect='off'
        value={value}
        onChange={(event) => {
          setDrafts({ ...drafts, [mode]: event.target.value });
          setError('');
        }}
        onKeyDown={(event) => {
          if (
            event.key === 'Enter' &&
            !event.nativeEvent.isComposing &&
            (event.metaKey || event.ctrlKey)
          ) {
            event.preventDefault();
            apply();
          }
        }}
      />
    </Modal>
  );
}
