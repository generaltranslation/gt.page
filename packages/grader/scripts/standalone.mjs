// Emit a copyable TypeScript file as well as the JS bundle and declarations.
// The sources use named local imports with no aliases or module side effects.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import ts from 'typescript';

const roots = ['src', '../en/src'].map((dir) => resolve(dir) + sep);
const english = JSON.parse(readFileSync('../en/package.json', 'utf8'));
const entry = resolve('src/index.ts');
const seen = new Set();
const sections = [];

// Follow the same public subpaths as the ESM build. The English package
// emits one .js file per .ts source with the same relative path.
function sourcePath(path, name) {
  let dependency;
  if (/^\.\.?\//.test(name)) {
    dependency = resolve(dirname(path), name.replace(/\.js$/, '.ts'));
  } else if (name === english.name || name.startsWith(english.name + '/')) {
    const key = '.' + name.slice(english.name.length);
    const output = english.exports[key]?.default;
    if (output?.startsWith('./dist/')) {
      const source = output
        .replace('./dist/', './src/')
        .replace(/\.js$/, '.ts');
      dependency = resolve('../en', source);
    }
  }
  if (!dependency || !roots.some((root) => dependency.startsWith(root))) {
    throw new Error(`External import: ${name}`);
  }
  return dependency;
}

function collect(path) {
  if (seen.has(path)) return;
  seen.add(path);
  const source = readFileSync(path, 'utf8');
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest);
  const body = [];
  for (const statement of file.statements) {
    if (ts.isImportDeclaration(statement)) {
      collect(sourcePath(path, statement.moduleSpecifier.text));
    } else if (ts.isExportDeclaration(statement)) {
      if (statement.moduleSpecifier) {
        collect(sourcePath(path, statement.moduleSpecifier.text));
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
