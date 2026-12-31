import {
  Plugin,
  PluginKey,
  type EditorState,
  type Transaction,
} from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';
import type { ReadabilityResult } from 'gt-grader';
import type {
  ExternalCheck,
  ExternalMatch,
  Finding,
  GradeRequest,
  GradeResponse,
  Report,
  RuleRunner,
  Settings,
  Snapshot,
} from './document.ts';
import {
  externalFindings,
  mapReport,
  prepare,
  projectEdit,
} from './projection.ts';
import type { ValueRange } from './values.ts';

export type Passage = { from: number; to: number };
type GradingState = {
  settings: Settings;
  decorations: DecorationSet;
  dismissed: Finding[];
  // The reported findings, in the order their highlights are numbered.
  issues: readonly Finding[];
  // The last finding with an accepted fix. Its note and highlight go at once
  // instead of waiting for the regrade.
  resolved?: Finding;
  // Passages waiting for the external check. Undefined once it settles, and
  // after an edit until the new text has been compared with the last check.
  pending?: readonly Passage[];
  check?: ExternalCheck;
};
const key = new PluginKey<GradingState>('gt-grader');

export function pendingPassages(state: EditorState) {
  return key.getState(state)?.pending;
}

// Dismiss one occurrence in this editor, without editing the document,
// adding an undo step, or disabling the check for other passages.
export function dismissIssue(view: EditorView, issue: Finding) {
  if (view.isDestroyed) return;
  const state = key.getState(view.state);
  if (!state) return;
  view.dispatch(
    view.state.tr.setMeta(key, {
      dismissed: [...state.dismissed, issue],
    })
  );
}

// Mark the transaction that applies a finding's fix.
export function resolveIssue(tr: Transaction, issue: Finding) {
  return tr.setMeta(key, { resolved: issue });
}

export function resolvedIssue(state: EditorState) {
  return key.getState(state)?.resolved;
}

function visible(issues: Finding[], dismissed: Finding[]) {
  if (!dismissed.length || !issues.length) return issues;
  const id = ({ type, from, to }: Finding) => type + ':' + from + ':' + to;
  const hidden = new Map(dismissed.map((item) => [id(item), item.text]));
  const remaining = issues.filter((item) => hidden.get(id(item)) !== item.text);
  return remaining.length === issues.length ? issues : remaining;
}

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

export function updateExternalCheck(view: EditorView, check?: ExternalCheck) {
  if (key.getState(view.state)?.check !== check)
    view.dispatch(view.state.tr.setMeta(key, { check }));
}

export function createGradingPlugin(
  settings: Settings,
  onResult: (
    report: Report,
    doc: EditorView['state']['doc'],
    current: Settings
  ) => void,
  runRules?: RuleRunner
) {
  return new Plugin<GradingState>({
    key,
    state: {
      init: () => ({
        settings,
        decorations: DecorationSet.empty,
        dismissed: [],
        issues: [],
        pending: [],
      }),
      apply(tr, prev) {
        const update: Partial<GradingState> | undefined = tr.getMeta(key);
        if (update?.settings)
          return {
            settings: update.settings,
            check: prev.check,
            dismissed: prev.dismissed,
            pending: prev.pending,
            issues: [],
            resolved: prev.resolved,
            decorations: DecorationSet.empty,
          };
        if (update?.dismissed) return { ...prev, dismissed: update.dismissed };
        if (update?.decorations)
          return {
            ...prev,
            decorations: update.decorations,
            issues: update.issues ?? prev.issues,
            pending: update.pending,
          };
        if (update && 'check' in update)
          return {
            ...prev,
            check: update.check,
            pending: [],
            dismissed: prev.dismissed.filter(
              (item) => item.type !== prev.check?.rule.id
            ),
          };
        if (!tr.docChanged) return prev;
        // Follow insertions before the match. An edit to the match itself
        // can produce a new comment.
        const dismissed: Finding[] = [];
        for (const item of prev.dismissed) {
          const from = tr.mapping.map(item.from, 1);
          const to = tr.mapping.map(item.to, -1);
          // Projected prose may skip markup inside the mapped range.
          if (
            from < to &&
            tr.doc.textBetween(from, to) ===
              tr.before.textBetween(item.from, item.to)
          )
            dismissed.push({ ...item, from, to });
        }
        const pending = prev.pending?.flatMap(({ from, to }) => {
          const start = tr.mapping.map(from, 1);
          const end = tr.mapping.map(to, -1);
          return start < end ? [{ from: start, to: end }] : [];
        });
        let { decorations } = prev;
        if (update?.resolved) {
          const index = prev.issues.indexOf(update.resolved);
          decorations = decorations.remove(
            decorations.find(
              undefined,
              undefined,
              (spec) => spec.issue === index
            )
          );
        }
        return {
          settings: prev.settings,
          pending,
          issues: prev.issues,
          resolved: update?.resolved ?? prev.resolved,
          check:
            prev.check?.recheckAfterEdit === undefined ? undefined : prev.check,
          dismissed,
          decorations: decorations.map(tr.mapping, tr.doc),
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
      let scan: AbortController | undefined;
      let scanTimer: ReturnType<typeof setTimeout> | undefined;
      let findings: Finding[] = [];
      let waiting: Passage[] = [];
      let settled = false;
      let refresh: (() => void) | undefined;

      function cancelScan() {
        clearTimeout(scanTimer);
        scanTimer = undefined;
        scan?.abort();
        scan = undefined;
        settled = false;
      }

      // Wait for both the current projection and any quiet period. Keep the
      // controller after completion so a local regrade never repeats a scan.
      async function scanOnce() {
        const check = key.getState(view.state)?.check;
        if (!check || scan || scanTimer || previous?.doc !== view.state.doc)
          return;
        const { snapshot } = previous;
        scan = new AbortController();
        const { signal } = scan;
        try {
          const matches = await check.run(snapshot, signal);
          if (signal.aborted) return;
          findings = externalFindings(snapshot, check.rule, matches);
          settled = true;
        } catch {
          // The host reports errors for this request. Local checks stay live.
          return;
        }
        refresh?.();
      }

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
        let base: Report | undefined;
        let localMarks: DecorationSet | undefined;
        const isCurrent = () =>
          !stopped &&
          !view.isDestroyed &&
          revision === id &&
          doc === view.state.doc &&
          key.getState(view.state)?.settings === current;

        function decorate(report: Report) {
          const marks: Decoration[] = [];
          const rule = report.external?.rule;
          report.issues.forEach((issue, i) => {
            const { type } = issue;
            const color = type === rule?.id ? rule.color : colors.get(type);
            const attrs = {
              class: 'gt-issue gt-' + type,
              ...(color ? { style: '--mark:' + color } : {}),
              'data-issue': String(i),
            };
            const spec = { issue: i };
            if (issue.spans) {
              for (const { from, to } of issue.spans)
                marks.push(Decoration.inline(from, to, attrs, spec));
            } else
              marks.push(Decoration.inline(issue.from, issue.to, attrs, spec));
          });
          return DecorationSet.create(doc, marks);
        }
        function display() {
          if (!base || !isCurrent()) return;
          const { check, dismissed } = key.getState(view.state)!;
          const rule = check?.rule;
          const issues = visible(base.issues, dismissed);
          if (issues !== base.issues) {
            base = { ...base, issues };
            localMarks = undefined;
          }
          localMarks ??= decorate(base);
          const extra = visible(findings, dismissed);
          const data: Report =
            extra.length && rule
              ? {
                  ...base,
                  issues: [...base.issues, ...extra].sort(
                    (a, b) => a.from - b.from || b.to - a.to
                  ),
                  external: { rule, base },
                }
              : base;
          view.dispatch(
            view.state.tr.setMeta(key, {
              decorations: data.external ? decorate(data) : localMarks,
              issues: data.issues,
              pending: settled ? undefined : waiting,
            })
          );
          onResult(data, doc, current);
        }
        function publish() {
          if (!result || !isCurrent()) return;
          base = mapReport(snapshot, current, result, custom);
          localMarks = undefined;
          display();
        }
        refresh = display;
        const check = key.getState(view.state)?.check;
        if (check && !settled) {
          const plan = check.plan?.(snapshot);
          const locate = (matches: ExternalMatch[]) =>
            externalFindings(snapshot, check.rule, matches);
          findings = locate(plan?.kept ?? []);
          waiting = locate(
            plan?.pending.map((range) => ({ ...range, type: check.rule.id })) ??
              []
          );
        }
        if (check) void scanOnce();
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
          const before = key.getState(prev);
          const after = key.getState(editor.state);
          const edited = prev.doc !== editor.state.doc;
          if (before?.check !== after?.check || (edited && before?.check)) {
            cancelScan();
            const hadFindings = findings.length > 0;
            findings = [];
            waiting = [];
            if (edited) before?.check?.onInvalidate?.();
            else if (hadFindings) refresh?.();
            if (edited && after?.check?.recheckAfterEdit !== undefined) {
              scanTimer = setTimeout(() => {
                scanTimer = undefined;
                void scanOnce();
              }, after.check.recheckAfterEdit);
            } else if (after?.check) void scanOnce();
          } else if (before?.dismissed !== after?.dismissed && !edited)
            refresh?.();
          const changed = before?.settings !== after?.settings;
          if (!changed && !edited) return;
          clearTimeout(timer);
          // An accepted fix, bulk paste or removal is already a batch. For
          // ordinary typing coalesce nearby keys, leaving more time for long
          // documents and the synchronous fallback where publishing can cost
          // several frames.
          const size = editor.state.doc.content.size;
          const bulk =
            before?.resolved !== after?.resolved ||
            Math.abs(size - prev.doc.content.size) >= 32;
          const delay = worker && size <= 50_000 ? 60 : 130;
          timer = setTimeout(run, changed || bulk ? 0 : delay);
        },
        destroy() {
          stopped = true;
          cancelScan();
          queued = undefined;
          clearTimeout(timer);
          worker?.terminate();
          local?.dispose();
        },
      };
    },
  });
}
