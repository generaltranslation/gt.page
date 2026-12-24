import type { PageDocument } from './storage'
import { schema, serialize } from './editor/schema.ts'

const p = (text: string) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] })
const h = (text: string) => ({ ...p(text), type: 'heading', attrs: { level: 2 } })
export function makeDocument(
  title = '',
  content: PageDocument['content'] = { type: 'doc', content: [p('')] },
): PageDocument {
  const now = Date.now()
  return { id: crypto.randomUUID(), title, content, createdAt: now, updatedAt: now }
}
export const sample = {
  type: 'doc',
  content: [
    {
      type: 'image',
      attrs: { src: '/landscape.svg', alt: 'Layers of blue mountains over a glacial lake' },
    },
    p(
      'A word can travel a long way before it reaches us. It crosses a border, loses a syllable, picks up a new meaning, and quietly settles into the language of a place it has never been.',
    ),
    h('A landscape of words'),
    p(
      'In the mountains, a path is rarely just a path. There is a word for the narrow track worn by sheep, another for the route that is taken in winter, and a third for the trail that disappears under the snow.',
    ),
    p(
      'On a map, all three are represented by the same thin line. On foot, the difference matters.',
    ),
    h('What travels with a word'),
    p(
      'My grandmother called the last light on the peaks by a name I have only ever heard in her kitchen. She said it very softly, almost as if a louder voice might put the light out.',
    ),
    p(
      'For years I thought the word meant sunset. Then one evening, long after the sun had gone, she pointed at a pink stripe on a distant ridge and said it again.',
    ),
    h('The work of translation'),
    p(
      'I could use a whole sentence to explain what she meant. I could describe the precise shade of pink and the way it climbs the mountain as the valley darkens.',
    ),
    p('Or I could ask you to wait here with me for a few minutes, until the light comes back.'),
  ],
}
export const sampleTitle = 'The shape of language'
export function starterDocs() {
  const docs = [
    makeDocument(sampleTitle, sample),
    makeDocument('Field notes', {
      type: 'doc',
      content: [
        h('Along the ridge'),
        p('The snow is gone from the south face. I can hear the water before I see the stream.'),
        h('Questions for the next walk'),
        {
          type: 'bullet_list',
          content: [
            'How many names does the stream have?',
            'Where does the old road cross it?',
            'Who still uses the high pass in spring?',
          ].map((text) => ({ type: 'list_item', content: [p(text)] })),
        },
      ],
    }),
    makeDocument('Welcome to gt.page', {
      type: 'doc',
      content: [
        h('Start writing'),
        p(
          'Choose New document to start a draft. Give it a title and press Enter to begin. Select text and use the toolbar for lists, headings, links and images.',
        ),
        h('Make your own rules'),
        p(
          'The Writing panel checks your text as you type. Click a highlight to inspect it. Open Manage rules to change the reading target or add your own phrases and suggested replacements.',
        ),
        h('Customize the editor'),
        p(
          'Open Customize and choose ChatGPT, Claude or another AI tool. Describe what you want to change, then try the result on a sample essay. You can ask for another change or edit the source yourself before you keep it.',
        ),
        h('Keep your work'),
        p(
          'Your drafts live in this browser on this device. Use Version history to save a snapshot before a big change. Export a gt.page file for a backup you can import later. Clearing site data erases local drafts and customizations.',
        ),
      ],
    }),
  ]
  return docs.map((doc, i) => ({ ...doc, updatedAt: doc.updatedAt - i * 1000 }))
}
export function plaintext(doc: PageDocument) {
  const body = schema.nodeFromJSON(doc.content)
  return body.textBetween(0, body.content.size, '\n\n', (node) =>
    node.type.name === 'hard_break' ? '\n' : '',
  )
}
export async function readFile(file: File) {
  const text = await file.text()
  if (!file.name.toLowerCase().endsWith('.json'))
    return makeDocument(file.name.replace(/\.[^.]+$/, ''), {
      type: 'doc',
      content: text.split(/\r?\n/).map(p),
    })
  const { title, content } = JSON.parse(text)
  const body = schema.nodeFromJSON(content)
  if (typeof title !== 'string' || body.type !== schema.topNodeType) throw Error('Invalid document')
  body.check()
  return makeDocument(title, body.toJSON())
}
async function landscapeUri() {
  const response = await fetch('/landscape.svg')
  if (!response.ok) throw Error('Could not include the illustration in the export.')
  return 'data:image/svg+xml;base64,' + btoa(await response.text())
}
const exportTypes = {
  html: 'text/html',
  md: 'text/markdown;charset=utf-8',
  json: 'application/json',
  txt: 'text/plain',
}
export async function download(doc: PageDocument, format: keyof typeof exportTypes) {
  const name = doc.title.trim() || 'Untitled'
  let result = ''
  if (format === 'json') result = JSON.stringify(doc, null, 2)
  if (format === 'txt') result = [doc.title, plaintext(doc)].join('\n\n')
  if (format === 'md') {
    const { markdown } = await import('./markdown.ts')
    result = await markdown(doc, landscapeUri)
  }
  if (format === 'html') {
    const title = document.createElement('h1')
    title.textContent = name
    let html = serialize(schema.nodeFromJSON(doc.content))
    if (html.includes('src="/landscape.svg"')) {
      html = html.replaceAll('src="/landscape.svg"', 'src="' + (await landscapeUri()) + '"')
    }
    result =
      '<!doctype html><meta charset="utf-8"><title>' +
      title.innerHTML +
      '</title><style>body{font:17px/1.7 system-ui;max-width:680px;margin:60px auto;padding:0 20px}img{max-width:100%;height:auto}h1,h2{line-height:1.2;letter-spacing:-.03em}</style>' +
      title.outerHTML +
      html
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([result], { type: exportTypes[format] }))
  link.download = name + '.' + format
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
