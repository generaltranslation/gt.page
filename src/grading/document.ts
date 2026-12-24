import type { Node } from 'prosemirror-model'
import type { Target } from 'gt-grader'

export type Rule = { id: string; phrase: string; replacement: string; message: string }
export type Settings = { target: Target; disabled: string[]; rules: Rule[] }
export type Finding = {
  type: string
  from: number
  to: number
  text: string
  message?: string
  replacement?: string
}
export type Report = {
  score: number
  words: number
  letters: number
  sentences: number
  issues: Finding[]
}

export type Snapshot = {
  text: string
  runs: { start: number; pos: number }[]
}
export type Request = { snapshot: Snapshot; settings: Settings }

// Formatting can split a word into several text nodes without using any
// document positions. A gap, on the other hand, means a block or inline atom.
// Give each uninterrupted run one offset pair, both in UTF-16 units.
export function project(doc: Node): Snapshot {
  const runs: Snapshot['runs'] = []
  let text = ''
  let end = -1
  doc.descendants((node, pos) => {
    // Omit the title from grading while retaining its ProseMirror positions.
    if (node.type.name === 'title') return false
    if (!node.isText) return
    if (pos !== end) {
      if (text.length) text += '\n'
      runs.push({ start: text.length, pos })
    }
    text += node.text
    end = pos + node.nodeSize
  })
  return { text, runs }
}
