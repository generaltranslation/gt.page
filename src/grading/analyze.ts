import { checkTypes } from './checks.ts';
import { grade } from 'gt-grader';
import { mapFindings, type Report, type Request } from './document.ts';

export function analyze({ snapshot, settings }: Request): Report {
  const { disabled, target } = settings;
  const builtIns = disabled.length
    ? checkTypes.filter((type) => !disabled.includes(type))
    : undefined;
  const { issues, ...stats } = grade(snapshot.text, { target, builtIns });
  return { ...stats, issues: mapFindings(snapshot, issues) };
}
