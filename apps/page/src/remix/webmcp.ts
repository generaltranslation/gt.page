import { desktopErrors } from './errors.ts';
import { toolDefinitions, type ToolCall } from './toolDefinitions.ts';

type Tool = (typeof toolDefinitions)[number] & {
  execute: (args: unknown) => Promise<object>;
};
type ModelContext = {
  registerTool: (
    tool: Tool,
    options: { signal: AbortSignal }
  ) => void | Promise<unknown>;
  unregisterTool?: (name: string) => void;
};

export function modelContext(
  doc: Document,
  nav: Navigator
): ModelContext | undefined {
  for (const target of [doc, nav]) {
    const api = (target as { modelContext?: ModelContext }).modelContext;
    if (typeof api?.registerTool === 'function') return api;
  }
}

export function registerTools(
  context: ModelContext,
  call: ToolCall,
  failed: () => void
) {
  const controller = new AbortController();
  const { signal } = controller;
  function close() {
    if (signal.aborted) return;
    controller.abort();
    // Older WebMCP implementations predate the signal option.
    if (context.unregisterTool)
      for (const { name } of toolDefinitions) {
        try {
          context.unregisterTool(name);
        } catch {
          /* Already unregistered. */
        }
      }
  }
  function reject() {
    if (signal.aborted) return;
    close();
    failed();
  }
  for (const definition of toolDefinitions) {
    try {
      const result = context.registerTool(
        {
          ...definition,
          execute: async (args) =>
            signal.aborted
              ? { error: desktopErrors.closed }
              : call(definition.name, args ?? {}, signal),
        },
        { signal }
      );
      void Promise.resolve(result).catch(reject);
    } catch {
      reject();
      break;
    }
  }
  return close;
}
