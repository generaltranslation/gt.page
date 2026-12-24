import { Plugin, PluginKey } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import { project, type Report, type Request, type Settings } from './document.ts'

export type { Rule, Settings, Finding, Report } from './document.ts'

type GradingState = { settings: Settings; decorations: DecorationSet }
const key = new PluginKey<GradingState>('gt-grader')

export function updateGrading(view: EditorView, settings: Settings): void {
  if (key.getState(view.state)?.settings !== settings) {
    view.dispatch(view.state.tr.setMeta(key, { settings }))
  }
}

export function createGradingPlugin(settings: Settings, onResult: (report: Report) => void) {
  return new Plugin<GradingState>({
    key,
    state: {
      init: () => ({ settings, decorations: DecorationSet.empty }),
      apply(tr, prev) {
        const update: Partial<GradingState> | undefined = tr.getMeta(key)
        if (update?.settings) return { settings: update.settings, decorations: DecorationSet.empty }
        if (update?.decorations) return { ...prev, decorations: update.decorations }
        if (!tr.docChanged) return prev
        return { ...prev, decorations: prev.decorations.map(tr.mapping, tr.doc) }
      },
    },
    props: { decorations: (state) => key.getState(state)?.decorations },
    view(view) {
      let stopped = false
      let busy = false
      let timer: ReturnType<typeof setTimeout> | undefined
      let worker: Worker | undefined
      try {
        worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
        worker.onerror = () => {
          worker?.terminate()
          worker = undefined
          busy = false
          if (!stopped && !timer) run()
        }
      } catch {
        // Browsers that block module workers can still grade locally.
      }

      // At most one job runs at a time. If typing outruns a pass, only send
      // the latest document after the debounce period, never the backlog.
      function run() {
        timer = undefined
        if (busy) return
        busy = true
        const doc = view.state.doc
        const current = key.getState(view.state)!.settings
        function complete(data: Report) {
          busy = false
          if (stopped || view.isDestroyed) return
          if (doc !== view.state.doc || key.getState(view.state)?.settings !== current) {
            if (!timer) run()
            return
          }
          const marks = data.issues.map(({ from, to, type }, i) =>
            Decoration.inline(from, to, {
              class: 'gt-issue gt-' + type,
              'data-issue': String(i),
            }),
          )
          view.dispatch(
            view.state.tr.setMeta(key, { decorations: DecorationSet.create(doc, marks) }),
          )
          onResult(data)
        }
        const request: Request = { settings: current, snapshot: project(doc) }
        if (worker) {
          worker.onmessage = ({ data }: MessageEvent<Report>) => complete(data)
          worker.postMessage(request)
        } else {
          void import('./analyze.ts').then(({ analyze }) => {
            if (!stopped) complete(analyze(request))
          })
        }
      }

      timer = setTimeout(run, 0)
      return {
        update(editor, prev) {
          const changed = key.getState(prev)?.settings !== key.getState(editor.state)?.settings
          if (!changed && prev.doc === editor.state.doc) return
          clearTimeout(timer)
          timer = setTimeout(run, changed ? 0 : 130)
        },
        destroy() {
          stopped = true
          clearTimeout(timer)
          worker?.terminate()
        },
      }
    },
  })
}
