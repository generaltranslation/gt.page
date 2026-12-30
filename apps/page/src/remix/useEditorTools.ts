import { toolErrors } from './errors.ts';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { ToolState } from './editorTools.ts';
import type { ToolCall } from './toolDefinitions.ts';
import type { TransformCache } from './compiler.ts';

export function useEditorTools(state: ToolState, safe: boolean) {
  const current = useRef(state);
  const controller = useRef<ToolCall>(undefined);
  useLayoutEffect(() => {
    current.current = state;
  });
  const call = useCallback<ToolCall>(async (name, args, signal) => {
    try {
      if (!controller.current) {
        const { createEditorTools } = await import('./editorTools.ts');
        const cache: TransformCache = new Map();
        controller.current ??= createEditorTools({
          current: () => current.current,
          original: async () => (await import('./sources.ts')).original,
          compile: async (sources) =>
            (await import('./compiler.ts')).compile(sources, cache),
        });
      }
      return await controller.current(name, args, signal);
    } catch {
      return { error: toolErrors.start };
    }
  }, []);

  useEffect(() => {
    if (
      safe ||
      (!('modelContext' in document) && !('modelContext' in navigator))
    )
      return;
    let live = true;
    let unregister: (() => void) | undefined;
    void import('./webmcp.ts')
      .then(({ modelContext, registerTools }) => {
        if (!live) return;
        const context = modelContext(document, navigator);
        if (!context) return;
        unregister = registerTools(context, call, () => {
          // Desktop pairing also works via the visible editor controls.
        });
      })
      .catch(() => {});
    return () => {
      live = false;
      unregister?.();
    };
  }, [safe, call]);
  return call;
}
