import { useRef, useState, type SyntheticEvent } from 'react';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Undo2,
  Redo2,
  Link2,
  List,
  ListOrdered,
  TextQuote,
  CodeXml,
  ImagePlus,
  Minus,
  Plus,
  Check,
  Unlink,
} from 'lucide-react';
import { toggleMark, wrapIn, lift } from 'prosemirror-commands';
import { wrapInList, liftListItem } from 'prosemirror-schema-list';
import { redo, undo } from 'prosemirror-history';
import {
  TextSelection,
  type Command,
  type EditorState,
} from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import {
  isFontSize,
  markdownUrl,
  maxFontSize,
  minFontSize,
  safeUrl,
  schema,
  type MarkName,
  type NodeName,
} from './schema';
import { focusInput, Picker } from './Surfaces';
import { EditorMenu } from './EditorMenu';
import type { PasteUrl } from './clipboard';
import { selectedLink } from './context';
import { editor, toolbar } from './messages.en-US.ts';
import { textStylePicker } from './textStyle';
import { changeFontSize, selectedFontSize } from './fontSize';
import { formatMessage } from './locale';

const sizes = [
  8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 30, 36, 48, 60, 72, 96,
].map((value) => ({ value, label: String(value) }));
const sizeHint = formatMessage(toolbar.fontSizeRange, {
  min: minFontSize,
  max: maxFontSize,
});

function active(state: EditorState | undefined, name: MarkName | NodeName) {
  if (!state) return false;
  const { from, to, empty, $from } = state.selection;
  const mark = schema.marks[name];
  if (mark)
    return empty
      ? !!mark.isInSet(state.storedMarks || $from.marks())
      : state.doc.rangeHasMark(from, to, mark);
  for (let i = $from.depth; i; i--)
    if ($from.node(i).type === schema.nodes[name]) return true;
  return false;
}

export function Toolbar({
  view,
  onIssue,
  onPasteUrl,
  linked,
}: {
  view: EditorView;
  onIssue: (index: number) => void;
  onPasteUrl?: PasteUrl;
  linked?: boolean;
}) {
  const { state } = view;
  const [editLink, setEditLink] = useState(false);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const image = useRef<HTMLInputElement>(null);
  const open = () => {
    setError('');
    const link = selectedLink(state.selection);
    if (link) {
      view.dispatch(
        state.tr.setSelection(
          TextSelection.create(state.doc, link.from, link.to)
        )
      );
    }
    setUrl(link?.href ?? '');
    setEditLink(true);
  };
  function closeLink() {
    setEditLink(false);
    view.focus();
  }
  // Enter clicks the default button even in Preview, where the sandbox blocks
  // form submission before the submit event can fire.
  function applyLink(event: SyntheticEvent) {
    event.preventDefault();
    link();
  }
  function link(remove = false) {
    const { selection, doc } = view.state;
    const { from, to } = selection;
    const address = url.trim();
    const repositoryLink =
      doc.attrs.format === 'mdx' &&
      !safeUrl(address) &&
      markdownUrl(address) &&
      (address === selectedLink(selection)?.href ||
        /^(?:[#/?]|\.{1,2}\/)|\.(?:mdx?|markdown)(?:[?#]|$)/i.test(address));
    const href =
      repositoryLink || safeUrl(address) ? address : 'https://' + address;
    if (!remove && !repositoryLink) {
      try {
        const parsed = new URL(href);
        if (!/^(https?:|mailto:)$/.test(parsed.protocol)) throw Error();
      } catch {
        setError(toolbar.invalidUrl);
        return;
      }
    }
    const tr = view.state.tr;
    if (!remove && from === to) tr.insertText(address, from);
    tr.removeMark(from, to, schema.marks.link);
    if (!remove)
      tr.addMark(
        from,
        to === from ? from + address.length : to,
        schema.marks.link.create({ href })
      );
    view.dispatch(tr.scrollIntoView());
    closeLink();
  }
  function insertImage(file: File) {
    if (
      !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(
        file.type
      ) ||
      file.size > 8_000_000
    ) {
      setError(toolbar.invalidImage);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (view.isDestroyed) return;
      view.dispatch(
        view.state.tr
          .replaceSelectionWith(
            schema.nodes.image.create({ src: reader.result, alt: file.name })
          )
          .scrollIntoView()
      );
      view.focus();
    };
    reader.readAsDataURL(file);
  }
  return (
    <div className='toolbar-frame'>
      <ToolbarControls
        editor={{
          view,
          linked,
          openLink: open,
          chooseImage: () => {
            view.focus();
            image.current?.click();
          },
        }}
      />
      {!linked && (
        <input
          hidden
          ref={image}
          aria-label={toolbar.chooseImage}
          type='file'
          accept='image/png,image/jpeg,image/webp,image/gif'
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) insertImage(file);
            e.target.value = '';
          }}
        />
      )}
      <EditorMenu
        view={view}
        linked={linked}
        onPasteUrl={onPasteUrl}
        onIssue={onIssue}
        onLink={open}
        onOpen={() => {
          setEditLink(false);
          setError('');
        }}
        onError={setError}
      />
      {editLink && (
        <form
          className='linkbar'
          onKeyDownCapture={(e) => {
            if (e.key === 'Enter' && e.repeat) e.preventDefault();
            if (e.key === 'Escape' && !e.nativeEvent.isComposing) closeLink();
          }}
          onSubmit={applyLink}
        >
          <input
            ref={focusInput}
            placeholder={toolbar.pasteUrl}
            value={url}
            aria-label={toolbar.linkAddress}
            onChange={(e) => setUrl(e.target.value)}
          />
          <button
            type='submit'
            aria-label={toolbar.applyLink}
            disabled={!url.trim()}
            onClick={applyLink}
          >
            <Check size={16} />
          </button>
          {!state.selection.empty && active(state, 'link') && (
            <button
              aria-label={editor.removeLink}
              type='button'
              onClick={() => link(true)}
            >
              <Unlink size={16} />
            </button>
          )}
          <button type='button' onClick={closeLink}>
            {editor.cancel}
          </button>
        </form>
      )}
      {error && (
        <button
          type='button'
          className='inline-error'
          onClick={() => setError('')}
        >
          {error} ×
        </button>
      )}
    </div>
  );
}

// The initial HTML uses the same controls before a document is available.
export function ToolbarControls({
  editor,
}: {
  editor?: {
    view: EditorView;
    linked?: boolean;
    openLink: () => void;
    chooseImage: () => void;
  };
}) {
  const view = editor?.view;
  const linked = editor?.linked;
  const state = view?.state;
  const size = view ? selectedFontSize(view) : '';
  function run(cmd: Command) {
    if (!view) return;
    view.focus();
    cmd(view.state, view.dispatch, view);
  }
  function button(
    title: string,
    Icon: typeof Bold,
    command: Command | Exclude<MarkName, 'link' | 'font_size'>,
    isActive?: boolean,
    disabled?: boolean
  ) {
    return (
      <button
        type='button'
        key={title}
        aria-label={title}
        title={title}
        disabled={disabled}
        aria-pressed={isActive}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() =>
          typeof command === 'string'
            ? run(toggleMark(schema.marks[command]))
            : run(command)
        }
      >
        <Icon size={16} />
      </button>
    );
  }
  function list(name: 'bullet_list' | 'ordered_list') {
    return active(state, name)
      ? liftListItem(schema.nodes.list_item)
      : wrapInList(schema.nodes[name]);
  }
  return (
    <div className='toolbar' role='toolbar' aria-label={toolbar.formatting}>
      {button(toolbar.undo, Undo2, undo, undefined, !state || !undo(state))}
      {button(toolbar.redo, Redo2, redo, undefined, !state || !redo(state))}
      <i />
      <Picker
        className='block-picker'
        aria-label={toolbar.textStyle}
        {...(view ? textStylePicker(view, linked) : { options: [] })}
      />
      <i />
      {button(
        toolbar.decreaseFontSize,
        Minus,
        changeFontSize('decrease'),
        undefined,
        size === undefined || size === minFontSize
      )}
      <Picker
        editable
        className='size-picker'
        aria-label={toolbar.fontSize}
        disabled={size === undefined}
        value={size ?? ''}
        options={sizes}
        validate={isFontSize}
        hint={sizeHint}
        onChange={(pt) => {
          if (view) changeFontSize(pt)(view.state, view.dispatch, view);
        }}
        onDismiss={() => view?.focus()}
      />
      {button(
        toolbar.increaseFontSize,
        Plus,
        changeFontSize('increase'),
        undefined,
        size === undefined || size === maxFontSize
      )}
      <i />
      {button(toolbar.bold, Bold, 'strong', active(state, 'strong'))}
      {button(toolbar.italic, Italic, 'em', active(state, 'em'))}
      {button(
        toolbar.underline,
        Underline,
        'underline',
        active(state, 'underline')
      )}
      {button(toolbar.strike, Strikethrough, 'strike', active(state, 'strike'))}
      <i />
      {button(
        toolbar.link,
        Link2,
        () => {
          editor?.openLink();
          return true;
        },
        active(state, 'link')
      )}
      {!linked && (
        <button
          type='button'
          aria-label={toolbar.insertImage}
          title={toolbar.insertImage}
          onMouseDown={(e) => e.preventDefault()}
          onClick={editor?.chooseImage}
        >
          <ImagePlus size={16} />
        </button>
      )}
      <i />
      {button(
        toolbar.bulletList,
        List,
        list('bullet_list'),
        active(state, 'bullet_list')
      )}
      {button(
        toolbar.numberedList,
        ListOrdered,
        list('ordered_list'),
        active(state, 'ordered_list')
      )}
      {!linked && (
        <>
          {button(
            toolbar.blockQuote,
            TextQuote,
            active(state, 'blockquote')
              ? lift
              : wrapIn(schema.nodes.blockquote),
            active(state, 'blockquote')
          )}
          {button(toolbar.inlineCode, CodeXml, 'code', active(state, 'code'))}
          {button(toolbar.divider, Minus, (state, dispatch) => {
            dispatch?.(
              state.tr
                .replaceSelectionWith(schema.nodes.horizontal_rule.create())
                .scrollIntoView()
            );
            return true;
          })}
        </>
      )}
    </div>
  );
}
