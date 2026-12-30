import { createHighlighterCore, type HighlighterCore } from 'shiki/core';
import { createOnigurumaEngine } from 'shiki/engine/oniguruma';
import { bundledLanguages } from 'shiki/langs';
import light from 'shiki/themes/github-light.mjs';
import dark from 'shiki/themes/github-dark.mjs';
import {
  maxCodeTokens,
  type CodeBlock,
  type CodeToken,
  type HighlightCode,
} from '../editor/codeBlocks.ts';

// The docs distinguish HTTP methods even though the grammar gives them all
// the same keyword color.
const methods = new Map([
  ['GET', 'light-dark(hsl(142 76% 45%), hsl(118 38% 34%))'],
  ['POST', 'light-dark(#3b82f6, #60a5fa)'],
  ['PUT', '#f59e0b'],
  ['PATCH', '#f97316'],
  ['DELETE', 'light-dark(hsl(0 84% 60%), hsl(0 63% 51%))'],
]);

function tokens(
  shiki: HighlighterCore,
  { lang, text }: CodeBlock
): CodeToken[] {
  const lines = shiki.codeToTokensWithThemes(text, {
    lang,
    themes: { light: 'github-light', dark: 'github-dark' },
    tokenizeMaxLineLength: 4096,
  });
  const result: CodeToken[] = [];
  for (const line of lines) {
    for (const { content, offset, variants } of line) {
      const day = variants.light?.color;
      const night = variants.dark?.color;
      // Leave punctuation and whitespace to the block's foreground color.
      if (
        !day ||
        !night ||
        (day === '#24292E' && night === '#E1E4E8') ||
        !content.trim()
      )
        continue;
      const method = lang === 'http' && methods.get(content.trim());
      // A single dense fence can otherwise fill the entire editor with spans.
      if (result.length >= maxCodeTokens / 2) return [];
      result.push({
        from: offset,
        to: offset + content.length,
        color: method || 'light-dark(' + day + ',' + night + ')',
      });
    }
  }
  return result;
}

// Load only the grammars named in the document, in parallel with the engine.
// Shiki's aliases share loaders. Never build an import path from document text.
const grammars = new Map(Object.entries(bundledLanguages));

export function createSyntaxHighlighter(
  loadWasm: () => Promise<Response>
): HighlightCode {
  let shiki: HighlighterCore | undefined;
  return async (blocks) => {
    const loaded = new Set(shiki?.getLoadedLanguages());
    const loaders = new Set(
      blocks
        .filter(({ lang }) => !loaded.has(lang))
        .map(({ lang }) => grammars.get(lang))
        .filter((load) => load !== undefined)
    );
    if (!shiki && !loaders.size) return blocks.map(() => []);
    const langs = Array.from(loaders, (load) =>
      load().then(
        (grammar) => grammar.default,
        () => []
      )
    );
    if (!shiki) {
      shiki = await createHighlighterCore({
        engine: createOnigurumaEngine(loadWasm),
        themes: [light, dark],
        langs,
      });
    } else if (langs.length) {
      await shiki.loadLanguage(...langs);
    }
    const available = new Set(shiki.getLoadedLanguages());
    let remaining = maxCodeTokens;
    const result: CodeToken[][] = [];
    for (const block of blocks) {
      let spans: CodeToken[] = [];
      if (available.has(block.lang)) {
        try {
          spans = tokens(shiki, block);
        } catch {
          // A failed grammar shouldn't affect the other blocks.
        }
      }
      if (spans.length > remaining) break;
      result.push(spans);
      remaining -= spans.length;
      if (!remaining) break;
    }
    return result;
  };
}
