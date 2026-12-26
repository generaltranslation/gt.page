import { globSync, readFileSync } from 'node:fs';
import { parse, type Declaration } from 'postcss';

export const owner = 'src/editor/surfaces.css';
const surface =
  /\b(?:menu|dropdown|sidebar|popover|library|studio|writing|linkbar|finding)\b(?!-)|::picker\(select\)/;

function guarded(decl: Declaration) {
  for (
    let parent = decl.parent;
    parent && parent.type !== 'root';
    parent = parent.parent
  ) {
    if (
      parent.type === 'atrule' &&
      parent.name === 'media' &&
      /^\(prefers-reduced-motion:\s*no-preference\)$/.test(parent.params)
    )
      return true;
  }
  return false;
}

export function checkMotion(file: string, css: string) {
  const errors: string[] = [];
  const required = new Set([
    '.menu',
    '.menu[inert]',
    '[data-sidebar]:where([data-enter])',
    'select::picker(select)',
  ]);
  const root = parse(css, { from: file });
  root.walkAtRules('keyframes', (rule) => {
    if (file !== owner && rule.params === 'popover-in')
      errors.push(file + ' Define popover-in only in ' + owner);
  });
  root.walkDecls((decl) => {
    const { prop, value, parent } = decl;
    const location = file + ':' + decl.source?.start?.line;
    if (prop.startsWith('--popover-') && file !== owner) {
      errors.push(location + ' Define shared motion tokens in ' + owner);
    }
    if (!/^(animation|transition)(-|$)/.test(prop) || parent?.type !== 'rule')
      return;
    if (file !== owner) {
      if (
        parent.selectors.some((selector) =>
          surface.test(selector.split(/\s+|[>+~]/).at(-1) ?? '')
        )
      )
        errors.push(location + ' Keep dropdown and sidebar motion in ' + owner);
      return;
    }
    if (!guarded(decl))
      errors.push(location + ' Respect prefers-reduced-motion.');
    const shared =
      prop === 'animation'
        ? value === 'popover-in var(--popover-motion)'
        : prop === 'transition' &&
          value.includes('var(--popover-transition)') &&
          !/\d(?:ms|s)\b/.test(value);
    if (!shared)
      errors.push(
        location + ' Use the shared popover animation or transition.'
      );
    for (const selector of parent.selectors) required.delete(selector);
  });
  if (file === owner) {
    for (const selector of required)
      errors.push(file + ' Missing motion for ' + selector);
  }
  return errors;
}

if (import.meta.main) {
  const files = new Set([
    owner,
    ...globSync('src/**/*.css').map((file) => file.replaceAll('\\', '/')),
  ]);
  for (const file of files) {
    for (const error of checkMotion(file, readFileSync(file, 'utf8'))) {
      console.error(error);
      process.exitCode = 1;
    }
  }
}
