// Emit a copyable TypeScript file as well as the JS bundle and declarations.
// The sources use named local imports with no aliases or module side effects.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';

const seen = new Set();
const sections = [];
function collect(path) {
  if (seen.has(path)) return;
  seen.add(path);
  const source = readFileSync(path, 'utf8');
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest);
  const body = [];
  for (const statement of file.statements) {
    if (ts.isImportDeclaration(statement)) {
      const name = statement.moduleSpecifier.text;
      if (!name.startsWith('./')) throw new Error(`External import: ${name}`);
      collect(resolve(dirname(path), name.replace(/\.js$/, '.ts')));
    } else if (!ts.isExportDeclaration(statement)) {
      body.push(statement.getFullText(file).replace(/^export /m, ''));
    }
  }
  sections.push(body.join('').trim());
}

collect(resolve('src/index.ts'));
sections.push(
  'export { readability };',
  'export type { Issue, IssueType, ReadabilityOptions, ReadabilityResult };'
);
writeFileSync('dist/readability.ts', sections.join('\n\n') + '\n');
