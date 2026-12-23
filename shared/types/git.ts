export interface GitFile {
  /** Relative to the root of the repository */
  path: string
  /** Letters of `git status`, or null without changes there */
  staged: string | null
  unstaged: string | null
  /** Has to be resolved. Staging the file marks it as resolved. */
  conflict: boolean
}

export interface GitPush {
  /** Such as `origin/main` */
  target: string
  /** Commit that would be pushed */
  head: string
  /** Number of commits to push, or null when the target does not exist yet */
  ahead: number | null
  /** Number of commits that only the target has, as of the last fetch */
  behind: number
}

export interface GitStatus {
  root: string
  /** Null when no branch is checked out */
  branch: string | null
  files: GitFile[]
  /** Null without a branch, a commit, or a remote to push to */
  push: GitPush | null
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
  /** What would be committed or pushed is not what the user saw */
  | { reason: 'changed' }
  | { reason: 'git', message: string }
