import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';
import type { ReadabilityResult } from 'gt-grader';
import type {
  GradeRequest,
  GradeResponse,
  Report,
  RuleRunner,
  Settings,
  Snapshot,
} from './document.ts';
import { mapReport, prepare, projectEdit } from './projection.ts';
import type { ValueRange } from './values.ts';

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
      let fallback: typeof import('./document.ts') | undefined;
      let local:
        | ReturnType<typeof import('./analyze.ts').createAnalyzer>
        | undefined;
      let receive: (reply: GradeResponse) => void;
      let previous:
        | { settings: Settings; doc: typeof view.state.doc; snapshot: Snapshot }
        | undefined;
      let revision = 0;
      let checking = false;
      let queued: (() => Promise<void>) | undefined;

      // The custom-rule sandbox accepts one job at a time. Keep only the
      // latest waiting text and let the grader progress independently.
      async function checkRules() {
        if (checking) return;
        checking = true;
        while (queued && !stopped) {
          const check = queued;
          queued = undefined;
          await check();
        }
        checking = false;
      }

      try {
        worker = new Worker(new URL('./worker.ts', import.meta.url), {
          type: 'module',
        });
        worker.onerror = () => {
          worker?.terminate();
          worker = undefined;
          previous = undefined;
          busy = false;
          if (!stopped && !timer) run();
        };
      } catch {
        // Browsers that block module workers can still grade locally.
      }

      // Wait only for the first local result. Later findings for this
      // revision can arrive while the editor schedules the next pass.
      function run() {
        timer = undefined;
        if (busy) return;
        busy = true;
        const doc = view.state.doc;
        const current = key.getState(view.state)!.settings;
        const prior = previous?.settings === current ? previous : undefined;
        const partial = prior && projectEdit(prior, doc);
        const pending = partial
          ? { snapshot: partial.snapshot }
          : fallback
            ? { snapshot: fallback.project(doc) }
            : prepare(doc);
        if (pending.blocks) {
          function resume() {
            busy = false;
            if (!stopped && !timer) run();
          }
          if (worker) {
            worker.onmessage = ({
              data,
            }: MessageEvent<ValueRange[][] | GradeResponse>) => {
              if (!Array.isArray(data)) return;
              pending.remember(data);
              resume();
            };
            worker.postMessage({ blocks: pending.blocks });
          } else {
            void import('./document.ts').then(
              (module) => {
                fallback = module;
                resume();
              },
              () => {
                pending.remember([]);
                resume();
              }
            );
          }
          return;
        }
        const colors = new Map(
          current.rules
            ?.filter((rule) => !current.disabled.includes(rule.id))
            .map((rule) => [rule.id, rule.color])
        );
        const snapshot = pending.snapshot;
        const id = ++revision;
        const { text, opaque } = snapshot;
        // The session compares a full snapshot with its previous version.
        const request: GradeRequest = partial
          ? { id, edit: partial.edit }
          : prior
            ? { id, text, opaque }
            : { id, settings: current, text, opaque };
        previous = { settings: current, doc, snapshot };
        let result: ReadabilityResult | undefined;
        let custom: Awaited<ReturnType<RuleRunner>> | undefined;
        const isCurrent = () =>
          !stopped &&
          !view.isDestroyed &&
          revision === id &&
          doc === view.state.doc &&
          key.getState(view.state)?.settings === current;

        function publish() {
          if (!result || !isCurrent()) return;
          const data = mapReport(snapshot, current, result, custom);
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
        queued = undefined;
        if (colors.size && runRules) {
          queued = async () => {
            if (!isCurrent()) return;
            try {
              custom = await runRules(snapshot.text);
            } catch {
              custom = { issues: [], ruleErrors: [...colors.keys()] };
            }
            publish();
          };
          void checkRules();
        }
        receive = (reply) => {
          if (reply.id !== id || stopped || view.isDestroyed) return;
          if (!result) {
            busy = false;
            if (!isCurrent()) {
              if (!timer) run();
              return;
            }
          }
          // An issue-dependent score can still be pending. Release the worker
          // for newer edits without displaying a misleading numeric grade.
          if (reply.result.score === null) return;
          result = { ...reply.result, score: reply.result.score };
          publish();
        };
        if (worker) {
          worker.onmessage = ({ data }: MessageEvent<GradeResponse>) =>
            receive(data);
          worker.postMessage(request);
        } else if (local) {
          local.update(request);
        } else {
          void import('./analyze.ts').then(({ createAnalyzer }) => {
            if (stopped) return;
            local = createAnalyzer((reply) => receive(reply));
            local.update(request);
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
          queued = undefined;
          clearTimeout(timer);
          worker?.terminate();
          local?.dispose();
        },
      };
    },
  });
}
