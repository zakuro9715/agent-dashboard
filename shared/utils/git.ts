import type { GitFile } from '../types/git.ts'

/** Whether `git checkout -- <file>` can bring back the content. Git has no copy of untracked files. */
export function isDiscardable ({ unstaged, conflict }: GitFile): boolean {
  return !conflict && unstaged !== null && 'MDT'.includes(unstaged)
}
