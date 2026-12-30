import type { Node } from 'prosemirror-model';
import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

import {
  fences,
  maxCodeTokens,
  type CodeToken,
  type HighlightCode,
} from './codeBlocks.ts';

type Highlights = {
  nodes?: Node[];
  decorations: DecorationSet;
  pasted?: boolean;
};
const key = new PluginKey<Highlights>('code-highlight');

export function codeHighlight(highlight: HighlightCode) {
  return new Plugin<Highlights>({
    key,
    state: {
      init: () => ({ nodes: [], decorations: DecorationSet.empty }),
      apply(tr, prev) {
        const result: Highlights | undefined = tr.getMeta(key);
        if (result) return result;
        if (!tr.docChanged) return prev;
        // Prose edits shift entire fences without changing their tokens.
        let nodes = prev.nodes;
        const decorations = prev.decorations.map(tr.mapping, tr.doc, {
          onRemove: () => {
            nodes = undefined;
          },
        });
        return { nodes, decorations, pasted: tr.getMeta('paste') };
      },
    },
    props: { decorations: (state) => key.getState(state)?.decorations },
    view(view) {
      const cache = new WeakMap<Node, CodeToken[]>();
      let stopped = false;
      let busy = false;
      let timer: ReturnType<typeof setTimeout> | undefined;

      async function run() {
        timer = undefined;
        if (busy) return;
        const { doc } = view.state;
        const blocks = fences(doc);
        const previous = key.getState(view.state)!.nodes;
        if (
          previous?.length === blocks.length &&
          blocks.every(({ node }, i) => node === previous[i])
        )
          return;

        // ProseMirror shares immutable nodes across edits and undo. Only
        // send new fences to the worker, never the rest of the document.
        const pending = blocks.filter(({ node }) => !cache.has(node));
        if (pending.length) {
          busy = true;
          const tokens = await highlight(
            pending.map(({ lang, node }) => ({ lang, text: node.textContent }))
          ).catch(() => []);
          busy = false;
          if (stopped) return;
          // A dense batch may stop early. Leave those blocks uncached so
          // they can be highlighted if earlier fences are removed.
          pending.forEach(({ node }, i) => {
            const spans = tokens[i];
            if (spans) cache.set(node, spans);
          });
          if (doc !== view.state.doc) {
            scheduleIfIdle();
            return;
          }
        }

        const marks: Decoration[] = [];
        for (const { node, pos } of blocks) {
          const tokens = cache.get(node);
          if (!tokens || marks.length + tokens.length > maxCodeTokens) continue;
          for (const { from, to, color } of tokens) {
            marks.push(
              Decoration.inline(pos + 1 + from, pos + 1 + to, {
                class: 'code-token',
                style: '--token:' + color,
              })
            );
          }
        }
        view.dispatch(
          view.state.tr.setMeta(key, {
            nodes: blocks.map(({ node }) => node),
            decorations: DecorationSet.create(doc, marks),
          })
        );
      }

      function schedule(delay: number) {
        clearTimeout(timer);
        timer = setTimeout(() => void run(), delay);
      }
      function scheduleIfIdle() {
        if (!timer) schedule(0);
      }
      schedule(0);
      return {
        update(editor, prev) {
          if (editor.state.doc !== prev.doc)
            schedule(key.getState(editor.state)?.pasted ? 0 : 90);
        },
        destroy() {
          stopped = true;
          clearTimeout(timer);
        },
      };
    },
  });
}
