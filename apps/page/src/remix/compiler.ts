import { formatMessage, UserError } from '../editor/locale.ts';
import { compilerErrors } from './errors.ts';

export type Sources = Record<string, string>;
export type TransformCache = Map<string, { source: string; factory: string }>;

let bundle: Promise<string> | undefined;

async function load(path: string) {
  try {
    const response = await fetch(path);
    if (response.ok) return await response.text();
  } catch {
    // Fetch and stream errors can include private URLs.
  }
  throw new UserError(formatMessage(compilerErrors.load, { path }));
}

// This code runs exclusively in the isolated preview and its grading worker.
// Package imports come from the prebuilt registry. Relative imports never fetch.
const loader = `
  const cache = new Map()
  function load(id) {
    if (cache.has(id)) return cache.get(id).exports
    const module = { exports: {} }
    cache.set(id, module)
    function importError(message, name) {
      return new Error(message.replace(/{(file|name)}/g, (_, key) => key === 'file' ? id : name))
    }
    function require(name) {
      if (name === 'yaml' && !globalThis.vendor?.yaml) installYaml()
      if (globalThis.vendor && Object.hasOwn(globalThis.vendor, name)) return globalThis.vendor[name]
      if (!name.startsWith('./') && !name.startsWith('../')) {
        throw importError(${JSON.stringify(compilerErrors.unavailablePackage)}, name)
      }
      const path = id.split('/').slice(0,-1)
      for (const part of name.split('/')) {
        if (part === '..') path.pop()
        else if (part && part !== '.') path.push(part)
      }
      const base = path.join('/')
      for (const suffix of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
        if (Object.hasOwn(files, base + suffix)) return load(base + suffix)
      }
      throw importError(${JSON.stringify(compilerErrors.missingModule)}, name)
    }
    files[id](module, module.exports, require)
    return module.exports
  }
`;

const workerConstructor =
  /new\s+Worker\s*\(\s*new\s+URL\s*\(\s*['"]\.\/worker\.ts['"]\s*,\s*import\.meta\.url\s*\)\s*,\s*\{\s*type\s*:\s*['"]module['"]\s*,?\s*\}\s*\)/g;

// Only produce source strings here. Never execute a user's code in the host.
export async function compile(
  sources: Sources,
  cache: TransformCache = new Map()
): Promise<{ js: string; css: string }> {
  if (!sources['Page.tsx']) throw new UserError(compilerErrors.missingEntry);
  // Start both downloads on first preview, only after an edit is requested.
  bundle ??= load('/vendor.js').catch((error) => {
    bundle = undefined;
    throw error;
  });
  const [{ transform }, vendor] = await Promise.all([
    import('sucrase'),
    bundle,
  ]);
  const css: string[] = [];
  const factories: string[] = [];
  for (const [filePath, source] of Object.entries(sources)) {
    const name = JSON.stringify(filePath);
    if (filePath.endsWith('.css')) {
      css.push(source);
      factories.push(`[${name}]: function(){}`);
      continue;
    }
    if (!/\.tsx?$/.test(filePath)) continue;
    const previous = cache.get(filePath);
    if (previous?.source === source) {
      factories.push(previous.factory);
      continue;
    }
    const { code } = transform(
      filePath === 'grading/index.ts'
        ? source.replace(workerConstructor, 'createGradingWorker()')
        : source,
      {
        filePath,
        transforms: filePath.endsWith('.tsx')
          ? ['typescript', 'jsx', 'imports']
          : ['typescript', 'imports'],
        jsxRuntime: 'automatic',
        production: true,
        disableESTransforms: true,
      }
    );
    const factory = `[${name}]: function(module, exports, require) {\n${code}\n}`;
    cache.set(filePath, { source, factory });
    factories.push(factory);
  }

  // Use the same source in the frame and its worker. The worker only instantiates
  // the grader and its dependencies. It doesn't need the UI vendor bundle.
  const js = `${vendor}
    function start(entry) {
      installGrader()
      const files = {${factories.join(',\n')}}
      ${loader}
      return load(entry)
    }
    function createGradingWorker() {
      const blob = new Blob([
        installGrader.toString(), '\\n', installYaml.toString(),
        '\\n(', start.toString(), ')("grading/worker.ts")'
      ], {type:'text/javascript'})
      const url = URL.createObjectURL(blob)
      try { return new Worker(url) }
      finally { URL.revokeObjectURL(url) }
    }
    globalThis.React = globalThis.vendor.react
    globalThis.createRoot = globalThis.vendor['react-dom/client'].createRoot
    globalThis.Page = start('Page.tsx').default
    if (!globalThis.Page) throw new Error(${JSON.stringify(compilerErrors.missingExport)})
  `;
  return { js, css: css.join('\n') };
}
