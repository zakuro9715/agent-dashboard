import type { GitDiff, GitFailure, GitFile, GitPush, GitStatus } from '../../shared/types/git.ts'
import { spawn } from 'node:child_process'
import { isDiscardable } from '../../shared/utils/git.ts'
import { shellEnvironment } from './shell.ts'

const TIMEOUT = 15_000
/** Hooks can run linters and tests. */
const HOOKS_TIMEOUT = 5 * 60_000
const MAX_DIFF_LENGTH = 200_000
const MAX_ERROR_LENGTH = 4000

export class GitError extends Error {
  readonly failure: GitFailure

  constructor (failure: GitFailure) {
    super(`Git failed: ${'message' in failure ? failure.message : failure.reason}`)
    this.failure = failure
  }
}

interface GitOptions {
  input?: string
  timeout?: number
  /** Exit codes that are not errors */
  allowed?: number[]
}

function git (cwd: string, args: string[], { input = '', timeout = TIMEOUT, allowed = [0] }: GitOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const { GPG_TTY: _, ...env } = shellEnvironment(process.env, process.cwd())
    const child = spawn('git', args, {
      cwd,
      // Nobody could answer a prompt, and file names from the status are no patterns.
      env: { ...env, GIT_TERMINAL_PROMPT: '0', GIT_LITERAL_PATHSPECS: '1' },
      // Its own process group without a terminal, so that a timeout also ends the hooks.
      detached: true,
    })
    const stdout: Buffer[] = []
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      try {
        process.kill(-child.pid!, 'SIGTERM')
      } catch {
        // It has already ended.
      }
    }, timeout)

    child.stdout.on('data', (data: Buffer) => stdout.push(data))
    child.stderr.setEncoding('utf8').on('data', (text: string) => {
      stderr = (stderr + text).slice(-MAX_ERROR_LENGTH)
    })
    // Git may exit before reading the input, which the exit code already reports.
    child.stdin.on('error', () => {})
    child.stdin.end(input)
    child.once('error', error => {
      clearTimeout(timer)
      reject(error)
    })
    child.once('close', code => {
      clearTimeout(timer)
      const output = Buffer.concat(stdout).toString('utf8')
      if (code !== null && allowed.includes(code)) {
        resolve(output)
      } else {
        // `git commit` explains on stdout why there is nothing to commit.
        const message = stderr.trim() || output.trim().slice(-MAX_ERROR_LENGTH)
        reject(new GitError({ reason: 'git', message: timedOut ? `${message}\nTimed out`.trim() : message }))
      }
    })
  })
}

/** Parses `git status --porcelain=v2 --branch --no-renames -z`. */
export function parseStatus (output: string): Omit<GitStatus, 'root' | 'push'> {
  let branch: string | null = null
  const files: GitFile[] = []
  const letter = (value: string) => value === '.' ? null : value
  for (const line of output.split('\0')) {
    if (line.startsWith('# branch.head ')) {
      const name = line.slice('# branch.head '.length)
      branch = name === '(detached)' ? null : name
    } else if (line.startsWith('? ')) {
      files.push({ path: line.slice(2), staged: null, unstaged: '?', conflict: false })
    } else if (/^[1u] /.test(line)) {
      const conflict = line[0] === 'u'
      // The path comes last and may contain spaces.
      const path = line.split(' ').slice(conflict ? 10 : 8).join(' ')
      files.push(conflict
        ? { path, staged: null, unstaged: 'U', conflict }
        : { path, staged: letter(line[2]!), unstaged: letter(line[3]!), conflict })
    }
  }
  // Git lists untracked files last, so staging would move them.
  return { branch, files: files.toSorted((a, b) => a.path < b.path ? -1 : 1) }
}

async function findRoot (cwd: string): Promise<string | null> {
  try {
    return (await git(cwd, ['rev-parse', '--show-toplevel'])).replace(/\n$/, '') || null
  } catch (error) {
    if (error instanceof GitError) {return null}
    throw error
  }
}

/** Finds where `git push` sends the branch, and the arguments to push exactly that. */
async function findPush (root: string, branch: string | null): Promise<{ push: GitPush, args: string[] } | null> {
  if (!branch) {return null}
  const fields = ['objectname', 'push:short', 'push:remotename', 'push:remoteref', 'push:track,nobracket']
  const output = await git(root, ['for-each-ref', `--format=${fields.map(field => `%(${field})`).join('%00')}`, `refs/heads/${branch}`])
  const [head, target, remote, remoteRef, track = ''] = output.trim().split('\0')
  if (!head) {return null}

  // The remote `.` stands for a branch of this repository.
  if (target && remote && remote !== '.') {
    const count = (name: string) => Number(track.match(new RegExp(String.raw`${name} (\d+)`))?.[1] ?? 0)
    return {
      push: { target, head, ahead: track.includes('gone') ? null : count('ahead'), behind: count('behind') },
      args: ['--', remote, `${head}:${remoteRef || `refs/heads/${branch}`}`],
    }
  }
  const remotes = (await git(root, ['remote'])).split('\n').filter(Boolean)
  const fallback = remotes.includes('origin') ? 'origin' : (remotes.length === 1 ? remotes[0] : undefined)
  if (!fallback) {return null}
  return {
    push: { target: `${fallback}/${branch}`, head, ahead: null, behind: 0 },
    args: ['--set-upstream', '--', fallback, `refs/heads/${branch}:refs/heads/${branch}`],
  }
}

/** Returns null outside of repositories. */
export async function gitStatus (cwd: string): Promise<GitStatus | null> {
  const root = await findRoot(cwd)
  if (!root) {return null}
  // The agent uses the repository too, so looking at it must not lock it.
  const output = await git(root, [
    '--no-optional-locks', 'status', '--porcelain=v2', '--branch', '--no-renames', '--untracked-files=all', '-z',
  ])
  const status = parseStatus(output)
  return { root, ...status, push: (await findPush(root, status.branch))?.push ?? null }
}

async function requireStatus (cwd: string): Promise<GitStatus> {
  const status = await gitStatus(cwd)
  if (!status) {throw new GitError({ reason: 'invalid' })}
  return status
}

/** Only files with changes can be shown, so a request cannot read others. */
export async function gitDiff (cwd: string, path: unknown): Promise<GitDiff> {
  const { root, files } = await requireStatus(cwd)
  const file = files.find(file => file.path === path)
  if (!file) {return { staged: '', unstaged: '', truncated: false }}

  // The output as in a terminal, including the user's settings, except for the pager.
  const diff = (...args: string[]) =>
    git(root, ['--no-optional-locks', 'diff', '--color=always', '--no-renames', ...args], { allowed: [0, 1] })
  const [staged, unstaged] = await Promise.all([
    file.staged ? diff('--cached', '--', file.path) : '',
    file.unstaged === '?' ? diff('--no-index', '--', '/dev/null', file.path) : (file.unstaged ? diff('--', file.path) : ''),
  ])
  return {
    staged: staged.slice(0, MAX_DIFF_LENGTH),
    unstaged: unstaged.slice(0, MAX_DIFF_LENGTH),
    truncated: staged.length > MAX_DIFF_LENGTH || unstaged.length > MAX_DIFF_LENGTH,
  }
}

const isPaths = (value: unknown): value is string[] => Array.isArray(value) && value.every(path => typeof path === 'string')

/** Runs `git add` or `git reset` for files with changes. */
export async function gitStage (cwd: string, paths: unknown, stage: unknown): Promise<void> {
  if (!isPaths(paths) || typeof stage !== 'boolean') {throw new GitError({ reason: 'invalid' })}
  const { root, files } = await requireStatus(cwd)
  const requested = new Set(paths)
  // Git rejects all paths if one of them has nothing to add.
  const changed = files.filter(file => requested.has(file.path) && (stage ? file.unstaged : file.staged))
  if (changed.length === 0) {return}
  await git(root, [...stage ? ['add'] : ['reset', '--quiet'], '--pathspec-from-file=-', '--pathspec-file-nul'], {
    input: changed.map(file => file.path).join('\0'),
  })
}

/** Runs `git checkout` for a file, which loses its unstaged changes. Staged changes stay. */
export async function gitDiscard (cwd: string, path: unknown): Promise<void> {
  const { root, files } = await requireStatus(cwd)
  const file = files.find(file => file.path === path)
  if (!file || !isDiscardable(file)) {throw new GitError({ reason: 'changed' })}
  await git(root, ['checkout', '--quiet', '--', file.path])
}

/** Commits what is staged, if that is still what the user saw. */
export async function gitCommit (cwd: string, message: unknown, seen: unknown): Promise<void> {
  if (typeof message !== 'string' || !message.trim() || !isPaths(seen)) {throw new GitError({ reason: 'invalid' })}
  const { root, files } = await requireStatus(cwd)
  const staged = files.filter(file => file.staged).map(file => file.path)
  if (staged.length !== seen.length || !staged.every(path => seen.includes(path))) {
    throw new GitError({ reason: 'changed' })
  }
  await git(root, ['commit', '--quiet', '--file=-'], { input: message, timeout: HOOKS_TIMEOUT })
}

/** Pushes the branch, if the commit and the target are still what the user saw. Never forces. */
export async function gitPush (cwd: string, target: unknown, head: unknown): Promise<void> {
  const { root, branch } = await requireStatus(cwd)
  const found = await findPush(root, branch)
  if (!found || found.push.target !== target || found.push.head !== head) {throw new GitError({ reason: 'changed' })}
  await git(root, ['push', ...found.args], { timeout: HOOKS_TIMEOUT })
}
