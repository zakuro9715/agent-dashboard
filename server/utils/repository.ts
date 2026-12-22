import { readFile, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

/** Path of the main repository for a worktree, given the content of its `.git` file. */
export function worktreeRepository (directory: string, gitFile: string): string | null {
  const gitDir = gitFile.match(/^gitdir: (.+)$/m)?.[1]
  if (!gitDir) {return null}
  // The path is relative when worktree.useRelativePaths is set.
  return resolve(directory, gitDir).match(/^(.+?)(?:\/\.git)?\/worktrees\/[^/]+$/)?.[1] ?? null
}

/** Root of the repository that contains the directory, or the directory itself outside of repositories. */
export async function findRepository (cwd: string): Promise<string> {
  if (!cwd) {return ''}
  for (let directory = cwd; ; directory = dirname(directory)) {
    const path = join(directory, '.git')
    try {
      if ((await stat(path)).isDirectory()) {return directory}
      return worktreeRepository(directory, await readFile(path, 'utf8')) ?? directory
    } catch {
      // no repository at this level
    }
    if (directory === dirname(directory)) {return cwd}
  }
}
