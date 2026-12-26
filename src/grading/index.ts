import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';
import {
  mapFindings,
  project,
  type Report,
  type Request,
  type RuleRunner,
  type Settings,
} from './document.ts';

type GradingState = { settings: Settings; decorations: DecorationSet };
const key = new PluginKey<GradingState>('gt-grader');

// ProseMirror combines overlapping decorations onto one span. Prefer the
// most specific match, using its live mapped range while a regrade is pending.
export function issueForMark(view: EditorView, mark: HTMLElement) {
  const pos = view.posAtDOM(mark, 0);
  const matches = key.getState(view.state)?.decorations.find(pos, pos + 1);
  let nearest: Decoration | undefined;
  for (const match of matches ?? []) {
    if (match.to <= pos || match.from > pos) continue;
    if (!nearest || match.to - match.from < nearest.to - nearest.from)
      nearest = match;
  }
  return Number(nearest?.spec.issue ?? mark.dataset.issue);
}

export function updateGrading(view: EditorView, settings: Settings): void {
  if (key.getState(view.state)?.settings !== settings) {
    view.dispatch(view.state.tr.setMeta(key, { settings }));
  }
}

export function createGradingPlugin(
  settings: Settings,
  onResult: (report: Report) => void,
  runRules?: RuleRunner
) {
  return new Plugin<GradingState>({
    key,
    state: {
      init: () => ({ settings, decorations: DecorationSet.empty }),
      apply(tr, prev) {
        const update: Partial<GradingState> | undefined = tr.getMeta(key);
        if (update?.settings)
          return {
            settings: update.settings,
            decorations: DecorationSet.empty,
          };
        if (update?.decorations)
          return { ...prev, decorations: update.decorations };
        if (!tr.docChanged) return prev;
        return {
          ...prev,
          decorations: prev.decorations.map(tr.mapping, tr.doc),
        };
      },
    },
    props: { decorations: (state) => key.getState(state)?.decorations },
    view(view) {
      let stopped = false;
      let busy = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let worker: Worker | undefined;
      try {
        worker = new Worker(new URL('./worker.ts', import.meta.url), {
          type: 'module',
        });
        worker.onerror = () => {
          worker?.terminate();
          worker = undefined;
          busy = false;
          if (!stopped && !timer) run();
        };
      } catch {
        // Browsers that block module workers can still grade locally.
      }

      // At most one job runs at a time. If typing outruns a pass, only send
      // the latest document after the debounce period, never the backlog.
      function run() {
        timer = undefined;
        if (busy) return;
        busy = true;
        const doc = view.state.doc;
        const current = key.getState(view.state)!.settings;
        const colors = new Map(
          current.rules
            ?.filter((rule) => !current.disabled.includes(rule.id))
            .map((rule) => [rule.id, rule.color])
        );
        const request: Request = { settings: current, snapshot: project(doc) };
        const custom =
          colors.size && runRules
            ? runRules(request.snapshot.text).catch(() => ({
                issues: [],
                ruleErrors: [...colors.keys()],
              }))
            : undefined;
        function finish(data: Report) {
          if (!custom) return complete(data);
          void custom.then(({ issues, ruleErrors }) => {
            if (
              !stopped &&
              doc === view.state.doc &&
              key.getState(view.state)?.settings === current
            ) {
              data.ruleErrors = ruleErrors;
              data.issues.push(...mapFindings(request.snapshot, issues));
              data.issues.sort((a, b) => a.from - b.from || a.to - b.to);
            }
            complete(data);
          });
        }
        function complete(data: Report) {
          busy = false;
          if (stopped || view.isDestroyed) return;
          if (
            doc !== view.state.doc ||
            key.getState(view.state)?.settings !== current
          ) {
            if (!timer) run();
            return;
          }
          const marks = data.issues.map(({ from, to, type }, i) =>
            Decoration.inline(
              from,
              to,
              {
                class: 'gt-issue gt-' + type,
                ...(colors.has(type)
                  ? { style: '--mark:' + colors.get(type) }
                  : {}),
                'data-issue': String(i),
              },
              { issue: i }
            )
          );
          view.dispatch(
            view.state.tr.setMeta(key, {
              decorations: DecorationSet.create(doc, marks),
            })
          );
          onResult(data);
        }
        if (worker) {
          worker.onmessage = ({ data }: MessageEvent<Report>) => finish(data);
          worker.postMessage(request);
        } else {
          void import('./analyze.ts').then(({ analyze }) => {
            if (!stopped) finish(analyze(request));
          });
        }
      }

      timer = setTimeout(run, 0);
      return {
        update(editor, prev) {
          const changed =
            key.getState(prev)?.settings !==
            key.getState(editor.state)?.settings;
          if (!changed && prev.doc === editor.state.doc) return;
          clearTimeout(timer);
          timer = setTimeout(run, changed ? 0 : 130);
        },
        destroy() {
          stopped = true;
          clearTimeout(timer);
          worker?.terminate();
        },
      };
    },
  });
}
