import type { Node } from 'prosemirror-model';

// Markdown can include metadata after the language, e.g. TS title="types.ts".
export function fenceLanguage(info: string): string {
  return /^\s*(\S+)/.exec(info)?.[1]?.toLowerCase() ?? '';
}

// Only skip known source and data formats. Syntax highlighting also supports
// prose formats such as Markdown and can be disabled independently.
const codeLanguages = new Set(
  `javascript js cjs mjs jsx typescript ts cts mts tsx
   html xml css scss sass less vue svelte astro
   python py ruby rb php perl lua julia jl r matlab
   c c++ cpp csharp c# cs fsharp f# fs java kotlin kt kts scala groovy
   go rust rs swift objective-c objc objective-cpp dart zig
   elixir erlang erl clojure clj haskell hs ocaml common-lisp lisp scheme
   bash sh shell shellscript zsh fish console shellsession
   powershell ps ps1 vb cmd bat batch
   jsonc json5 jsonl toml ini properties env dotenv csv tsv
   sql graphql gql http proto protobuf docker dockerfile make makefile
   hcl terraform tf tfvars nginx diff patch regex regexp mermaid mmd`.split(
    /\s+/
  )
);

export function blockFormat(node: Node) {
  if (node.type.name === 'code_block') {
    const lang = fenceLanguage(node.attrs.info);
    if (lang === 'yaml' || lang === 'yml') return 'yaml';
    if (lang === 'json') return 'json';
    if (codeLanguages.has(lang)) return 'code';
  }
  // Imported frontmatter keeps its delimiters, including in saved drafts.
  if (node.type.name === 'mdx_block' && /^---[ \t]*\n/.test(node.textContent))
    return 'yaml';
}
