import { useState } from 'react';
import type { EditorView } from 'prosemirror-view';
import { Modal } from './Surfaces';
import { editorErrors } from './errors.ts';
import type { SourceRequest } from './jsxView.ts';
import { userMessage } from './locale.ts';
import { sourceEdit, tabsTemplate, targetSource } from './mdxEdit.ts';
import { editor, mdx } from './messages.en-US.ts';
import { serializeMarkdown } from './serializeMarkdown.ts';

type Mode = 'component' | 'tabs' | 'document';
type Props = { request: SourceRequest; view: EditorView; close: () => void };

export function MdxSource({ request, view, close }: Props) {
  const { target, state } = request;
  const [mode, setMode] = useState<Mode>('component');
  const [drafts, setDrafts] = useState<Partial<Record<Mode, string>>>({});
  const [error, setError] = useState('');
  const editing = !!target && !target.node.isTextblock;
  const [initial] = useState(() => targetSource(target));
  const [whole, setWhole] = useState('');
  const original =
    mode === 'document' ? whole : mode === 'tabs' ? tabsTemplate() : initial;
  const value = drafts[mode] ?? original;
  const title = editing
    ? mdx.source
    : mode === 'document'
      ? mdx.document
      : mode === 'tabs'
        ? mdx.insertTabs
        : mdx.insert;

  function apply() {
    try {
      if (view.isDestroyed || !view.editable) return;
      if ((!editing && mode !== 'document') || value !== original)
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
    <Modal label={title} onClose={close} onSubmit={apply}>
      <div className='jsx-source'>
        <h2>{title}</h2>
        {!editing && (
          <div className='jsx-modes'>
            {(['component', 'tabs', 'document'] as const).map((choice) => (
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
        {error && <p role='alert'>{error}</p>}
        <div className='jsx-actions'>
          <button type='button' onClick={close}>
            {editor.cancel}
          </button>
          <button type='submit' className='dark-button'>
            {editing && !value.trim()
              ? mdx.delete
              : editing || mode === 'document'
                ? mdx.apply
                : title}
          </button>
        </div>
      </div>
    </Modal>
  );
}
