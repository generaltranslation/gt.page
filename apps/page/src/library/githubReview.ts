import { githubDiff, githubText } from './githubChanges.ts';
import type { GitHubTarget } from './githubAccount.ts';
import type { PageDocument } from './storage.ts';

export type GitHubReview = Awaited<ReturnType<typeof reviewGitHubFile>>;

export async function reviewGitHubFile(
  doc: PageDocument,
  target: GitHubTarget
) {
  const original =
    typeof doc.githubSource === 'string' ? doc.githubSource : undefined;
  // Older drafts lack a baseline. Review against the current file and require
  // acknowledgement before using its SHA.
  const text = await githubText(doc, target.path, original ?? target.text);
  if (text === target.text) return { kind: 'current', target } as const;
  if (original !== undefined && original !== target.text)
    return { kind: 'conflict', target } as const;
  return {
    kind: 'changes',
    target,
    text,
    lines: githubDiff(target.text, text),
    unverified: original === undefined,
  } as const;
}
