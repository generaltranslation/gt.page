import {
  applyEdits,
  object,
  validPath,
  validateSources,
  type Sources,
} from './edits.ts';
import type { Revision } from './revisions.ts';
import { ruleDefinitions, type ToolCall } from './toolDefinitions.ts';

export type ToolState = {
  saved?: Revision;
  preview?: Revision;
  ready: boolean;
  failed: boolean;
  blocked: boolean;
  paused?: boolean;
  ruleCall?: ToolCall;
  rulePreview?: string;
  undoAvailable: boolean;
  show: (build?: Revision) => void;
  save: (build: Revision | 'undo') => void;
};

type Host = {
  current: () => ToolState;
  original: () => Promise<Sources>;
  compile: (source: Sources) => Promise<{ js: string; css: string }>;
};

function readSource(
  files: Sources,
  { file, line = 1, offset = 0 }: Record<string, unknown>
) {
  if (!validPath(file) || !Object.hasOwn(files, file))
    return { error: 'Choose a listed source file.' };
  const lines = files[file]!.split('\n');
  if (
    typeof line !== 'number' ||
    !Number.isSafeInteger(line) ||
    line < 1 ||
    line > lines.length ||
    typeof offset !== 'number' ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > lines[line - 1]!.length
  )
    return { error: 'Invalid line or offset.' };
  // Bound both the number of lines and the UTF-16 units returned for very long lines.
  const page = lines
    .slice(line - 1, line + 99)
    .join('\n')
    .slice(offset);
  const text = page.slice(0, 12000);
  if (text.length < page.length) {
    const parts = text.split('\n');
    return {
      file,
      line,
      text,
      nextLine: line + parts.length - 1,
      offset: (parts.length === 1 ? offset : 0) + parts.at(-1)!.length,
    };
  }
  return {
    file,
    line,
    text,
    nextLine: line + 100 <= lines.length ? line + 100 : undefined,
  };
}

// Both transports call this controller. Nothing here can request a document,
// a host file, a provider credential or a network address.
export function createEditorTools(host: Host): ToolCall {
  let busy = false;
  return async (name, args, signal) => {
    const state = host.current();
    if (signal?.aborted || state.blocked)
      return { error: 'The editor is unavailable.' };
    if (!object(args)) return { error: 'Invalid tool arguments.' };
    if (state.ruleCall && ruleDefinitions.some((tool) => tool.name === name)) {
      if (busy)
        return { error: 'A preview is compiling. Wait for it to finish.' };
      return state.ruleCall(name, args, signal);
    }
    const { saved, preview } = state;
    const source = async () => {
      const files =
        preview?.sources ?? saved?.sources ?? (await host.original());
      validateSources(files);
      return files;
    };
    let compiling = false;
    try {
      if (name === 'get_editor_state') {
        const files = await source();
        return {
          files: Object.keys(files).sort(),
          saved: saved?.id ?? null,
          preview: preview?.id ?? null,
          rulePreview: state.rulePreview,
          ready: state.ready,
          failed: state.failed,
          busy: busy || !!state.paused,
          undoAvailable: state.undoAvailable,
        };
      }
      if (name === 'read_editor_source')
        return readSource(await source(), args);
      if (state.paused)
        return {
          error: 'Wait for the gt.page tab to finish its current action.',
        };
      if (busy)
        return { error: 'A preview is compiling. Wait for it to finish.' };
      if (name === 'discard_editor_preview') {
        if (preview) state.show();
        return { discarded: !!preview };
      }
      if (name === 'save_editor_preview') {
        if (!preview || args.id !== preview.id || !state.ready || state.failed)
          return {
            error:
              'The exact preview must be ready and free of errors before saving.',
          };
        state.save(preview);
        return { saved: preview.id };
      }
      if (name === 'undo_editor_change') {
        if (!saved || saved.id !== args.id || !state.undoAvailable || preview)
          return {
            error:
              'Discard any preview and supply the latest saved revision with undo available.',
          };
        state.save('undo');
        return { undone: saved.id };
      }
      if (name !== 'preview_editor_changes')
        return { error: 'Unknown editor tool.' };
      busy = true;
      try {
        const before = await source();
        compiling = true;
        const { sources } = applyEdits(args, before);
        const files = Object.keys(sources).filter(
          (file) => sources[file] !== before[file]
        );
        if (!files.length) return { error: 'These edits make no changes.' };
        const build = await host.compile(sources);
        compiling = false;
        const now = host.current();
        if (
          signal?.aborted ||
          now.blocked ||
          now.paused ||
          now.preview !== preview ||
          now.saved !== saved
        )
          return { error: 'Preview canceled. Check the latest editor state.' };
        const id = crypto.randomUUID();
        now.show({ ...build, sources, id });
        return { preview: id, files, saved: false };
      } finally {
        busy = false;
      }
    } catch (e) {
      // Never return runtime errors from frames, browser storage or documents.
      return {
        error:
          compiling && e instanceof Error
            ? e.message.slice(0, 600)
            : 'Could not load or update the current editor. Check storage and reload if another tab changed it.',
      };
    }
  };
}
