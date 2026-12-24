import { useRef, useState } from 'react'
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
  ChevronDown,
  Minus,
  Check,
  Unlink,
} from 'lucide-react'
import { toggleMark, setBlockType, wrapIn, lift } from 'prosemirror-commands'
import { wrapInList, liftListItem } from 'prosemirror-schema-list'
import { redo, undo } from 'prosemirror-history'
import { TextSelection, type Command, type EditorState } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { schema } from './schema'

function active(state: EditorState, name: string) {
  const { from, to, empty, $from } = state.selection
  const mark = schema.marks[name]
  if (mark)
    return empty
      ? !!mark.isInSet(state.storedMarks || $from.marks())
      : state.doc.rangeHasMark(from, to, mark)
  for (let i = $from.depth; i; i--) if ($from.node(i).type === schema.nodes[name]) return true
  return false
}

export default function Toolbar({ view }: { view: EditorView }) {
  const { state } = view
  const [editLink, setEditLink] = useState(false)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const image = useRef<HTMLInputElement>(null)
  const open = () => {
    setError('')
    const { $from, empty } = state.selection
    const link = schema.marks.link.isInSet($from.nodeAfter?.marks || $from.marks())
    if (link && empty) {
      // A link can extend across several text nodes with different formatting.
      let start = $from.index(),
        end = start + 1
      while (start > 0 && link.isInSet($from.parent.child(start - 1).marks)) start--
      while (end < $from.parent.childCount && link.isInSet($from.parent.child(end).marks)) end++
      view.dispatch(
        state.tr.setSelection(
          TextSelection.create(state.doc, $from.posAtIndex(start), $from.posAtIndex(end)),
        ),
      )
    }
    setUrl(link ? link.attrs.href : '')
    setEditLink(true)
  }
  function run(cmd: Command) {
    view.focus()
    cmd(view.state, view.dispatch, view)
  }
  function link(remove = false) {
    const { from, to } = view.state.selection
    const href = /^(https?:\/\/|mailto:)/i.test(url.trim()) ? url.trim() : 'https://' + url.trim()
    if (!remove) {
      try {
        const parsed = new URL(href)
        if (!/^(https?:|mailto:)$/.test(parsed.protocol)) throw Error()
      } catch {
        setError('Enter a valid URL.')
        return
      }
    }
    const tr = view.state.tr
    if (!remove && from === to) tr.insertText(url.trim(), from)
    tr.removeMark(from, to, schema.marks.link)
    if (!remove)
      tr.addMark(
        from,
        to === from ? from + url.trim().length : to,
        schema.marks.link.create({ href }),
      )
    view.dispatch(tr.scrollIntoView())
    setEditLink(false)
    view.focus()
  }
  function insertImage(file: File) {
    if (
      !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) ||
      file.size > 8_000_000
    ) {
      setError('Choose a PNG, JPG, WebP or GIF under 8 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (view.isDestroyed) return
      view.dispatch(
        view.state.tr
          .replaceSelectionWith(schema.nodes.image.create({ src: reader.result, alt: file.name }))
          .scrollIntoView(),
      )
      view.focus()
    }
    reader.readAsDataURL(file)
  }
  const parent = state.selection.$from.parent
  const titleOnly =
    parent.type === schema.nodes.title && state.selection.$from.sameParent(state.selection.$to)
  const level = titleOnly
    ? 'title'
    : parent.type === schema.nodes.heading
      ? parent.attrs.level
      : parent.type === schema.nodes.code_block
        ? 'code'
        : 0
  function button(
    title: string,
    Icon: typeof Bold,
    command: Command | string,
    isActive?: boolean,
    disabled?: boolean,
  ) {
    return (
      <button
        type="button"
        key={title}
        aria-label={title}
        title={title}
        disabled={disabled ?? titleOnly}
        aria-pressed={isActive}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() =>
          typeof command === 'string' ? run(toggleMark(schema.marks[command])) : run(command)
        }
      >
        <Icon size={16} strokeWidth={1.85} />
      </button>
    )
  }
  function list(name: string) {
    return active(state, name)
      ? liftListItem(schema.nodes.list_item)
      : wrapInList(schema.nodes[name])
  }
  return (
    <div className="toolbar-frame">
      <div className="toolbar" role="toolbar" aria-label="Formatting">
        {button('Undo (⌘Z)', Undo2, undo, undefined, !undo(state))}
        {button('Redo (⇧⌘Z)', Redo2, redo, undefined, !redo(state))}
        <i />
        <label className="block-picker">
          <select
            aria-label="Text style"
            disabled={titleOnly}
            value={level}
            onChange={(e) => {
              const kind = e.target.value
              if (kind === 'code') run(setBlockType(schema.nodes.code_block))
              else
                run(
                  +kind
                    ? setBlockType(schema.nodes.heading, { level: +kind })
                    : setBlockType(schema.nodes.paragraph),
                )
            }}
          >
            {titleOnly && <option value="title">Title</option>}
            <option value={0}>Normal text</option>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                Heading {n}
              </option>
            ))}
            <option value="code">Code block</option>
          </select>
          <ChevronDown size={13} />
        </label>
        <i />
        {button('Bold (⌘B)', Bold, 'strong', active(state, 'strong'))}
        {button('Italic (⌘I)', Italic, 'em', active(state, 'em'))}
        {button('Underline (⌘U)', Underline, 'underline', active(state, 'underline'))}
        {button('Strikethrough', Strikethrough, 'strike', active(state, 'strike'))}
        <i />
        {button(
          'Link',
          Link2,
          () => {
            open()
            return true
          },
          active(state, 'link'),
        )}
        {button('Insert image', ImagePlus, () => {
          image.current?.click()
          return true
        })}
        <input
          hidden
          ref={image}
          aria-label="Choose image"
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) insertImage(file)
            e.target.value = ''
          }}
        />
        <i />
        {button('Bulleted list', List, list('bullet_list'), active(state, 'bullet_list'))}
        {button('Numbered list', ListOrdered, list('ordered_list'), active(state, 'ordered_list'))}
        {button(
          'Block quote',
          TextQuote,
          active(state, 'blockquote') ? lift : wrapIn(schema.nodes.blockquote),
          active(state, 'blockquote'),
        )}
        {button('Inline code', CodeXml, 'code', active(state, 'code'))}
        {button('Divider', Minus, () => {
          view.dispatch(
            view.state.tr
              .replaceSelectionWith(schema.nodes.horizontal_rule.create())
              .scrollIntoView(),
          )
          return true
        })}
      </div>
      {editLink && (
        <form
          className="linkbar"
          onSubmit={(e) => {
            e.preventDefault()
            link()
          }}
        >
          <input
            autoFocus
            placeholder="Paste a URL"
            value={url}
            aria-label="Link address"
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setEditLink(false)
                view.focus()
              }
            }}
          />
          <button aria-label="Apply link" disabled={!url.trim()}>
            <Check size={16} />
          </button>
          {!state.selection.empty && active(state, 'link') && (
            <button aria-label="Remove link" type="button" onClick={() => link(true)}>
              <Unlink size={16} />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditLink(false)
              view.focus()
            }}
          >
            Cancel
          </button>
        </form>
      )}
      {error && (
        <button className="inline-error" onClick={() => setError('')}>
          {error} ×
        </button>
      )}
    </div>
  )
}
