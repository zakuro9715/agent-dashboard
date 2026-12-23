export interface GitFile {
  /** Relative to the root of the repository */
  path: string
  /** Letters of `git status`, or null without changes there */
  staged: string | null
  unstaged: string | null
  /** Has to be resolved. Staging the file marks it as resolved. */
  conflict: boolean
}

export interface GitStatus {
  root: string
  /** Null when no branch is checked out */
  branch: string | null
  files: GitFile[]
}

/** Output of `git diff`, with colors */
export interface GitDiff {
  staged: string
  unstaged: string
  /** Whether a long diff was cut */
  truncated: boolean
}

export type GitFailure =
  | { reason: 'invalid' }
  /** The staged files are not the ones that the user saw */
  | { reason: 'changed' }
  | { reason: 'git', message: string }
