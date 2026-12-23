import type { SessionEntry, ToolEntry } from '../../shared/types/agent.ts'
import type { ChildProcess } from 'node:child_process'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { delimiter, sep } from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { shellEntry } from './agents/common.ts'

const MAX_OUTPUT_LENGTH = 100_000
const MAX_FINISHED_RUNS = 50
const KILL_DELAY = 3000

interface ShellRun {
  child: ChildProcess
  entry: ToolEntry
}

/** Commands run from the dashboard, by agent. They are only kept while the server runs. */
const runs = new Map<string, ShellRun[]>()

/** What the server and the package manager that started it add for themselves. */
const OWN_VARIABLES = /^(?:p?npm_.*|PNPM_SCRIPT_SRC_DIR|INIT_CWD|NODE|NODE_ENV|NODE_OPTIONS|NODE_PATH|HOST|PORT|(?:NITRO|NUXT|VITE)_.*|TMUX|TMUX_PANE)$/

/** The environment for commands in other projects, without the traces of this one. */
export function shellEnvironment (env: NodeJS.ProcessEnv, ownDirectory: string): NodeJS.ProcessEnv {
  const entries = Object.entries(env).filter(([name]) => !OWN_VARIABLES.test(name))
  const path = env.PATH?.split(delimiter).filter(directory => !directory.startsWith(ownDirectory + sep)).join(delimiter)
  return { ...Object.fromEntries(entries), PATH: path }
}

/** Prepares text for a paste. Escape sequences could end the paste early and act as keys. */
export function pastedText (text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, '')
}

/** Starts a command in a directory with the user's shell. Resolves once it has started. */
export async function runCommand (agent: string, cwd: string, command: string): Promise<void> {
  const child = spawn(process.env.SHELL || '/bin/sh', ['-c', command], {
    cwd,
    env: shellEnvironment(process.env, process.cwd()),
    // Its own process group, so that stopping it also reaches the programs it started.
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const entry: ToolEntry = {
    ...shellEntry({ id: `shell-${randomUUID()}`, timestamp: new Date().toISOString() }, command),
    output: '',
    running: true,
  }
  for (const stream of [child.stdout, child.stderr]) {
    // Keeps reading after the limit, as the command would block otherwise.
    stream.setEncoding('utf8').on('data', (text: string) => {
      entry.output = (entry.output + text).slice(0, MAX_OUTPUT_LENGTH)
    })
  }
  child.once('close', code => {
    entry.running = false
    entry.isError = code !== 0
  })

  await once(child, 'spawn')

  const others = runs.get(agent) ?? []
  const finished = others.filter(run => !run.entry.running)
  const dropped = new Set(finished.slice(0, Math.max(0, finished.length - MAX_FINISHED_RUNS + 1)))
  runs.set(agent, [...others.filter(run => !dropped.has(run)), { child, entry }])
}

function signal ({ child }: ShellRun, name: NodeJS.Signals) {
  try {
    process.kill(-child.pid!, name)
  } catch {
    // It has already ended.
  }
}

/** Returns whether the command was running. */
export function stopCommand (id: string): boolean {
  const run = [...runs.values()].flat().find(({ entry }) => entry.id === id)
  if (!run?.entry.running) {return false}
  signal(run, 'SIGTERM')
  setTimeout(() => {
    if (run.entry.running) {signal(run, 'SIGKILL')}
  }, KILL_DELAY).unref()
  return true
}

export function stopAllCommands (): void {
  for (const run of [...runs.values()].flat()) {
    if (run.entry.running) {signal(run, 'SIGTERM')}
  }
}

export function commandEntries (agent: string): ToolEntry[] {
  return (runs.get(agent) ?? []).map(({ entry }) =>
    ({ ...entry, output: stripVTControlCharacters(entry.output ?? '').replace(/\r\n/g, '\n') }))
}

/** Puts commands between the entries of a session by time. Both lists are in order already. */
export function mergeCommands (entries: SessionEntry[], commands: ToolEntry[]): SessionEntry[] {
  const time = (entry: SessionEntry) => Date.parse(entry.timestamp ?? '')
  const merged = [...entries]
  for (const command of commands) {
    // Entries without a time stay with the ones before them.
    const next = merged.findIndex(entry => time(entry) > time(command))
    merged.splice(next === -1 ? merged.length : next, 0, command)
  }
  return merged
}
