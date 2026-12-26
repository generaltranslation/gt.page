// Emit a copyable TypeScript file as well as the JS bundle and declarations.
// The sources use named local imports with no aliases or module side effects.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import ts from 'typescript';

const roots = ['src', 'packages/en/src'].map((dir) => resolve(dir) + sep);
const entry = resolve('src/index.ts');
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
      const dependency = resolve(dirname(path), name.replace(/\.js$/, '.ts'));
      if (
        !/^\.\.?\//.test(name) ||
        !roots.some((root) => dependency.startsWith(root))
      ) {
        throw new Error(`External import: ${name}`);
      }
      collect(dependency);
    } else if (ts.isExportDeclaration(statement)) {
      // Include the same source used to build the English workspace package.
      if (statement.moduleSpecifier?.text === '@gt-grader/en') {
        collect(resolve('packages/en/src/index.ts'));
      }
      // The entry re-exports types defined by the local modules above.
      if (path === entry && statement.isTypeOnly && statement.exportClause) {
        body.push(
          '\nexport type ' + statement.exportClause.getText(file) + ';\n'
        );
      }
    } else {
      const code = statement.getFullText(file);
      body.push(path === entry ? code : code.replace(/^export /m, ''));
    }
  }
  sections.push(body.join('').trim());
}

collect(entry);
writeFileSync('dist/grade.ts', sections.join('\n\n') + '\n');
