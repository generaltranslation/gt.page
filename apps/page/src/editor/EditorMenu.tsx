import { useEffect, useEffectEvent, useState } from 'react';
import {
  ArrowRight,
  ClipboardPaste,
  ClipboardType,
  Copy,
  ExternalLink,
  Link2,
  Pencil,
  Redo2,
  RemoveFormatting,
  Scissors,
  SpellCheck,
  SquareDashed,
  Trash2,
  Undo2,
  Unlink,
} from 'lucide-react';
import { deleteSelection, selectAll } from 'prosemirror-commands';
import { redo, undo } from 'prosemirror-history';
import { NodeSelection, type Command } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { issueForMark } from '../grading/index.ts';
import { clipboardAction, type PasteUrl } from './clipboard';
import { clearFormatting, contextSelection, mac, shortcut } from './context';
import { linkAction, linkTarget, removeLink, type OpenFile } from './links';
import { safeUrl, schema } from './schema';
import { ContextMenu } from './Surfaces';
import { editorErrors, clipboardErrors } from './errors.ts';
import { editor, editMenu } from './messages.en-US.ts';
import { formatMessage } from './locale.ts';

type Props = {
  view: EditorView;
  linked?: boolean;
  canCopy: boolean;
  onPasteUrl?: PasteUrl;
  onOpenLink?: OpenFile;
  onOpen: () => void;
  onLink: () => void;
  onIssue: (index: number) => void;
  onError: (message: string) => void;
};
type Anchor = { x: number; y: number; keyboard: boolean; issue?: number };

export function EditorMenu({
  view,
  linked,
  canCopy,
  onPasteUrl,
  onOpenLink,
  onOpen,
  onLink,
  onIssue,
  onError,
}: Props) {
  const [anchor, setAnchor] = useState<Anchor>();
  const open = useEffectEvent((event?: MouseEvent) => {
    const { state } = view;
    let x: number;
    let y: number;
    let target: Node;
    if (event) {
      x = event.clientX;
      y = event.clientY;
      target = event.target as Node;
      const hit = view.posAtCoords({ left: x, top: y });
      if (!hit) return;
      event.preventDefault();
      // Browsers also return the nearest text position in the empty right margin.
      const caret = view.coordsAtPos(hit.pos, hit.affinity);
      if (Math.abs(caret.left - x) > caret.bottom - caret.top) hit.affinity = 0;
      const selection = contextSelection(state, hit);
      if (!selection.eq(state.selection))
        view.dispatch(state.tr.setSelection(selection));
    } else {
      const { head, anchor } = state.selection;
      const side = head > anchor ? -1 : 1;
      const caret = view.coordsAtPos(head, side);
      x = caret.left;
      y = caret.bottom;
      target = view.domAtPos(head, side).node;
    }
    const el = target instanceof Element ? target : target.parentElement;
    const mark = el?.closest<HTMLElement>('[data-issue]');
    setAnchor({
      x,
      y,
      keyboard: !event,
      issue: mark ? issueForMark(view, mark) : undefined,
    });
    view.focus();
    onOpen();
  });

  useEffect(() => {
    const dom = view.dom;
    function mouseDown(e: MouseEvent) {
      // Keep the browser from replacing a selection before the contextmenu event.
      if (
        !e.shiftKey &&
        (e.button === 2 || (mac && e.ctrlKey && e.button === 0))
      )
        e.preventDefault();
    }
    function context(e: MouseEvent) {
      if (e.shiftKey || ('pointerType' in e && e.pointerType === 'touch'))
        return;
      if (e.button === 0 && !e.ctrlKey && !e.clientX && !e.clientY) {
        e.preventDefault();
        open();
      } else open(e);
    }
    function keyboard(e: KeyboardEvent) {
      const shortcut = mac
        ? e.metaKey && e.code === 'Backslash'
        : e.ctrlKey && e.code === 'KeyX';
      if (
        e.key === 'ContextMenu' ||
        (e.shiftKey && (e.key === 'F10' || shortcut))
      ) {
        e.preventDefault();
        open();
      }
    }
    dom.addEventListener('mousedown', mouseDown, true);
    dom.addEventListener('contextmenu', context);
    dom.addEventListener('keydown', keyboard);
    return () => {
      dom.removeEventListener('mousedown', mouseDown, true);
      dom.removeEventListener('contextmenu', context);
      dom.removeEventListener('keydown', keyboard);
    };
  }, [view]);

  if (!anchor || view.isDestroyed) return null;
  const { state } = view;
  const { selection } = state;
  const { empty, $from, $to } = selection;
  const node = selection instanceof NodeSelection ? selection.node : null;
  const singleBlock = $from.sameParent($to);
  const target = linkTarget(selection);
  const canFormat = !!target || !singleBlock;
  const link = target?.href;
  const issue = anchor.issue;
  function close(restore: boolean) {
    setAnchor(undefined);
    if (restore && !view.isDestroyed) view.focus();
  }
  async function copyLink(href: string) {
    try {
      await navigator.clipboard.writeText(href);
    } catch {
      if (
        !view.isDestroyed &&
        view.hasFocus() &&
        view.state.doc === state.doc &&
        view.state.selection.eq(selection)
      ) {
        onLink();
        onError(
          formatMessage(editorErrors.copyAddress, { keys: shortcut('C') })
        );
      }
    }
  }
  function item(
    label: string,
    Icon: typeof Copy,
    action: () => void,
    keys?: string,
    disabled = false
  ) {
    return (
      <button
        type='button'
        role='menuitem'
        tabIndex={-1}
        disabled={disabled}
        onClick={() => {
          close(true);
          action();
        }}
      >
        <Icon size={16} aria-hidden='true' />
        {label}
        {keys && <kbd aria-hidden='true'>{keys}</kbd>}
      </button>
    );
  }
  function command(
    label: string,
    Icon: typeof Copy,
    cmd: Command,
    keys?: string
  ) {
    return item(
      label,
      Icon,
      () => cmd(view.state, view.dispatch, view),
      keys,
      !cmd(state)
    );
  }
  function clipboard(
    action: Parameters<typeof clipboardAction>[1],
    Icon: typeof Copy,
    keys: string
  ) {
    return item(
      editMenu[action],
      Icon,
      () => {
        void clipboardAction(view, action, linked, onPasteUrl).then((ok) => {
          if (!ok && !view.isDestroyed)
            onError(formatMessage(clipboardErrors[action], { keys }));
        });
      },
      keys,
      empty && (action === 'copy' || action === 'cut')
    );
  }
  const openLink = link ? linkAction(link, view, onOpenLink) : undefined;
  return (
    <ContextMenu anchor={anchor} label={editMenu.actions} onClose={close}>
      {issue !== undefined && (
        <>
          {item(editMenu.showSuggestion, SpellCheck, () => onIssue(issue))}
          <hr />
        </>
      )}
      {clipboard('cut', Scissors, shortcut('X'))}
      {clipboard('copy', Copy, shortcut('C'))}
      {clipboard('paste', ClipboardPaste, shortcut('V'))}
      {clipboard('pastePlain', ClipboardType, shortcut('V', true))}
      {command(
        node?.type === schema.nodes.image
          ? editMenu.deleteImage
          : node?.type === schema.nodes.horizontal_rule
            ? editMenu.deleteDivider
            : editor.delete,
        Trash2,
        deleteSelection
      )}
      {command(editMenu.selectAll, SquareDashed, selectAll, shortcut('A'))}
      {canFormat && <hr />}
      {openLink &&
        item(
          editMenu.openLink,
          // The shortcut fills the end of the row, so the icon says whether
          // the link leaves gt.page.
          link && safeUrl(link) ? ExternalLink : ArrowRight,
          openLink,
          mac ? '⌥Enter' : 'Alt+Enter'
        )}
      {link &&
        canCopy &&
        item(editMenu.copyLink, Link2, () => void copyLink(link))}
      {target &&
        item(
          link ? editMenu.editLink : editMenu.insertLink,
          link ? Pencil : Link2,
          onLink,
          shortcut('K')
        )}
      {target &&
        link &&
        item(editor.removeLink, Unlink, () =>
          view.dispatch(removeLink(view.state, target))
        )}
      {canFormat &&
        command(editMenu.clearFormatting, RemoveFormatting, clearFormatting)}
      <hr />
      {command(editMenu.undo, Undo2, undo, shortcut('Z'))}
      {command(editMenu.redo, Redo2, redo, shortcut('Z', true))}
    </ContextMenu>
  );
}
