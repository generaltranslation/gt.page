import { useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react';
import { Copy, Pencil, Unlink } from 'lucide-react';
import type { EditorView } from 'prosemirror-view';
import { Popover } from './Surfaces';
import { shortcut } from './context';
import {
  applyLink,
  canOpenLink,
  linkAddress,
  linkText,
  removeLink,
  type LinkTarget,
} from './links';
import { editorErrors } from './errors.ts';
import { editor, editMenu, toolbar } from './messages.en-US.ts';
import { formatMessage } from './locale';

export type LinkPanel = { target: LinkTarget; editing: boolean };

export function LinkPopover({
  view,
  panel: { target, editing },
  editable,
  canCopy,
  onEdit,
  onDismiss,
}: {
  view: EditorView;
  panel: LinkPanel;
  editable: boolean;
  canCopy: boolean;
  onEdit: () => void;
  onDismiss: () => void;
}) {
  const popup = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const { from, to, href } = target;
  const [text, setText] = useState(() => linkText(view.state, target));
  const [address, setAddress] = useState(href ?? '');
  const [invalid, setInvalid] = useState(false);
  const [manualCopy, setManualCopy] = useState(false);

  useLayoutEffect(() => {
    const box = popup.current!;
    // Clicking the same link again light-dismisses the native popover before
    // the click handler runs. Reopen it even when its positions haven't moved.
    if (!box.matches(':popover-open')) box.showPopover();
    const paper = view.dom.closest('.paper');
    const scroll =
      paper && getComputedStyle(paper).overflowY === 'auto'
        ? paper
        : view.dom.closest('.scroll-page');
    function position() {
      if (view.isDestroyed || !box.isConnected) return;
      const start = view.coordsAtPos(from);
      const end = to === from ? start : view.coordsAtPos(to, -1);
      const bounds = scroll?.getBoundingClientRect();
      if (
        !editing &&
        bounds &&
        (end.bottom < bounds.top || start.top > bounds.bottom)
      ) {
        box.hidePopover();
        return;
      }
      const gap = 8;
      const below = end.bottom + gap;
      const above = start.top - gap - box.offsetHeight;
      const flip =
        below + box.offsetHeight > window.innerHeight - gap && above >= gap;
      const maxTop = window.innerHeight - gap - box.offsetHeight;
      box.style.top =
        Math.max(gap, Math.min(flip ? above : below, maxTop)) + 'px';
      box.style.left =
        Math.max(
          gap,
          Math.min(start.left, window.innerWidth - box.offsetWidth - gap)
        ) + 'px';
      box.style.transformOrigin = flip ? 'bottom left' : 'top left';
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(box);
    observer.observe(view.dom);
    function focus(event: FocusEvent) {
      if (
        event.target instanceof Node &&
        !box.contains(event.target) &&
        !view.dom.contains(event.target)
      )
        box.hidePopover();
    }
    document.addEventListener('focusin', focus);
    document.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    return () => {
      observer.disconnect();
      document.removeEventListener('focusin', focus);
      document.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
    };
  }, [view, target, editing, from, to]);

  useLayoutEffect(() => {
    if (editing || manualCopy) {
      field.current?.focus({ preventScroll: true });
      field.current?.select();
    }
  }, [editing, manualCopy]);

  function finish() {
    onDismiss();
    view.focus();
  }
  function unlink() {
    view.dispatch(removeLink(view.state, target));
    finish();
  }
  function apply(event: SyntheticEvent) {
    event.preventDefault();
    const url = linkAddress(
      address,
      view.state.doc.attrs.format === 'mdx',
      href
    );
    if (!url) {
      setInvalid(true);
      field.current?.focus();
      return;
    }
    const label = text === '' ? address.trim() : text;
    view.dispatch(applyLink(view.state, target, url, label));
    finish();
  }
  async function copyAddress(value: string, button: HTMLButtonElement) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      setManualCopy(true);
      return;
    }
    if (button.closest(':popover-open')) finish();
  }

  const remove = (
    <button
      type='button'
      aria-label={editor.removeLink}
      title={editor.removeLink}
      onClick={unlink}
    >
      <Unlink size={16} />
    </button>
  );
  return (
    <Popover
      ref={popup}
      className='linkbar'
      aria-label={
        editing
          ? href
            ? editMenu.editLink
            : editMenu.insertLink
          : toolbar.link
      }
      onDismiss={onDismiss}
    >
      {editing && editable ? (
        <form
          onKeyDownCapture={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter' && e.repeat) e.preventDefault();
            if (e.key === 'Escape') {
              e.preventDefault();
              finish();
            }
          }}
          onSubmit={apply}
        >
          {text !== undefined && (
            <label>
              {toolbar.linkText}
              <input
                value={text}
                placeholder={address.trim()}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
          )}
          <label>
            {toolbar.link}
            <input
              ref={field}
              aria-label={toolbar.linkAddress}
              placeholder={toolbar.pasteUrl}
              value={address}
              aria-invalid={invalid}
              autoComplete='off'
              spellCheck={false}
              onChange={(e) => {
                setInvalid(false);
                setAddress(e.target.value);
              }}
            />
          </label>
          {invalid && <span role='alert'>{editorErrors.invalidUrl}</span>}
          <div className='link-actions'>
            {href && remove}
            <button type='button' onClick={finish}>
              {editor.cancel}
            </button>
            {/* Preview blocks native form submission but still clicks the default button on Enter. */}
            <button
              type='submit'
              className='dark-button'
              aria-label={toolbar.applyLink}
              disabled={!address.trim()}
              onClick={apply}
            >
              {toolbar.apply}
            </button>
          </div>
        </form>
      ) : (
        href && (
          <>
            {manualCopy && canCopy ? (
              <label>
                {formatMessage(editorErrors.copyAddress, {
                  keys: shortcut('C'),
                })}
                <input ref={field} value={href} readOnly />
              </label>
            ) : canOpenLink(href) ? (
              <a
                href={href}
                title={href}
                target='_blank'
                rel='noopener noreferrer'
                aria-label={editMenu.openLink}
              >
                {href}
              </a>
            ) : (
              <span title={href}>{href}</span>
            )}
            {canCopy && (
              <button
                type='button'
                aria-label={editMenu.copyLink}
                title={editMenu.copyLink}
                onClick={(e) => void copyAddress(href, e.currentTarget)}
              >
                <Copy size={16} />
              </button>
            )}
            {editable && (
              <>
                <button
                  type='button'
                  aria-label={editMenu.editLink}
                  title={editMenu.editLink}
                  onClick={onEdit}
                >
                  <Pencil size={16} />
                </button>
                {remove}
              </>
            )}
          </>
        )
      )}
    </Popover>
  );
}
