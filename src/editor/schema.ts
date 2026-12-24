import { Schema, DOMSerializer, type Node as DocNode } from 'prosemirror-model'
import { schema as basic } from 'prosemirror-schema-basic'
import { addListNodes } from 'prosemirror-schema-list'

export function safeUrl(url: string, image = false) {
  if (image)
    return url === '/landscape.svg' || /^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(url)
  return /^(?:https?:\/\/|mailto:)/i.test(url)
}
const nodes = addListNodes(basic.spec.nodes, 'paragraph block*', 'block')
  // These nodes are only used by the live view. Neither belongs to the
  // block group, so a stored document cannot contain a second title.
  .addToEnd('page', { content: 'title block+' })
  .addToEnd('title', {
    content: 'text*',
    marks: '',
    selectable: false,
    isolating: true,
    toDOM: () => [
      'div',
      { class: 'doc-title', role: 'heading', 'aria-level': '1', 'aria-label': 'Document title' },
      0,
    ],
  })
  .update('heading', {
    ...basic.spec.nodes.get('heading'),
    attrs: {
      level: {
        default: 1,
        validate(level: number) {
          if (!Number.isInteger(level) || level < 1 || level > 6)
            throw new RangeError('Invalid heading level.')
        },
      },
    },
  })
  .update('image', {
    ...basic.spec.nodes.get('image'),
    inline: false,
    group: 'block',
    draggable: true,
    parseDOM: [
      {
        tag: 'img[src]',
        getAttrs: (el) => {
          const src = el.getAttribute('src')!
          return safeUrl(src, true) ? { src, alt: el.getAttribute('alt') } : false
        },
      },
    ],
    toDOM(node) {
      return [
        'img',
        { src: safeUrl(node.attrs.src, true) ? node.attrs.src : '', alt: node.attrs.alt ?? '' },
      ]
    },
  })
const marks = basic.spec.marks
  .addBefore('code', 'underline', {
    parseDOM: [{ tag: 'u' }, { style: 'text-decoration=underline' }],
    toDOM: () => ['u', 0],
  })
  .addBefore('code', 'strike', { parseDOM: [{ tag: 's' }, { tag: 'del' }], toDOM: () => ['s', 0] })
  .update('link', {
    ...basic.spec.marks.get('link'),
    toDOM(mark) {
      return [
        'a',
        { href: safeUrl(mark.attrs.href) ? mark.attrs.href : null, rel: 'noopener noreferrer' },
        0,
      ]
    },
  })
export const schema = new Schema({ nodes, marks })

export function serialize(node: DocNode) {
  const root = document.createElement('div')
  root.append(DOMSerializer.fromSchema(schema).serializeFragment(node.content))
  return root.innerHTML
}
