import type { AgentStatus, AgentSummary, SessionEntry, ToolEntry } from '../../../shared/types/agent.ts'
import type {JsonRecord} from '../jsonl.ts';
import type { AgentProvider } from './common.ts'
import { execFile } from 'node:child_process'
import { readlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { hostedTerminal } from '../agentHost.ts'
import {  readJsonl } from '../jsonl.ts'
import { openFilesOf, processStartDate, terminalProcessesOf } from '../proc.ts'
import { queryRow } from '../sqlite.ts'
import { paneOf } from '../tmux.ts'
import { contentText, formatInput, SendError, shellEntry, summarizeInput } from './common.ts'

const execFileAsync = promisify(execFile)

const root = () => process.env.CODEX_HOME || join(homedir(), '.codex')

export const codexServerSocket = () => join(root(), 'app-server-control/app-server-control.sock')

const ROLLOUT = /\/rollout-.*-([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\.jsonl$/

export function codexStatus (records: JsonRecord[]): AgentStatus {
  const last = records.findLast(({ type, payload }) =>
    type === 'event_msg' && ['task_started', 'task_complete', 'turn_aborted'].includes(payload?.type))
  return last?.payload.type === 'task_started' ? 'busy' : 'idle'
}

export function codexEntries (records: JsonRecord[]): SessionEntry[] {
  const entries: SessionEntry[] = []
  const tools = new Map<string, ToolEntry>()

  for (const [index, { type, payload, timestamp }] of records.entries()) {
    if (!payload) {continue}
    const base = { id: String(index), timestamp }
    const addMessage = (role: 'user' | 'assistant', content: unknown) => {
      const text = contentText(content).trim()
      if (text) {entries.push({ ...base, type: 'message', role, text })}
    }

    if (type === 'event_msg') {
      switch (payload.type) {
      case 'item_completed': {
        if (payload.item?.type === 'UserMessage') {addMessage('user', payload.item.content)}
        if (payload.item?.type === 'AgentMessage') {addMessage('assistant', payload.item.content)}
        if (payload.item?.type === 'CommandExecution' && payload.item.source === 'user_shell') {
          const { command, aggregated_output: output, exit_code: exitCode } = payload.item
          entries.push({ ...shellEntry(base, command?.at(-1) ?? ''), output: output ?? '', isError: exitCode !== 0 })
        }
      
      break;
      }
      case 'user_message': {
        addMessage('user', payload.message)
      
      break;
      }
      case 'agent_message': {
        addMessage('assistant', payload.message)
      
      break;
      }
      // No default
      }
    } else if (type === 'response_item') {
      if (payload.type === 'custom_tool_call' || payload.type === 'function_call') {
        const input = payload.input ?? payload.arguments
        const tool: ToolEntry = {
          ...base,
          type: 'tool',
          name: payload.name,
          summary: summarizeInput(input),
          input: formatInput(input),
        }
        tools.set(payload.call_id, tool)
        entries.push(tool)
      } else if (payload.type === 'custom_tool_call_output' || payload.type === 'function_call_output') {
        const tool = tools.get(payload.call_id)
        if (tool) {tool.output = contentText(payload.output)}
      }
    }
  }
  return entries
}

interface Rollout {
  pid: number
  path: string
}

async function openRollouts (): Promise<Map<string, Rollout>> {
  const sessions = join(root(), 'sessions/')
  const rollouts = new Map<string, Rollout>()
  for (const file of await openFilesOf('codex')) {
    const id = file.path.startsWith(sessions) && file.path.match(ROLLOUT)?.[1]
    if (id) {rollouts.set(id, file)}
  }
  return rollouts
}

interface CodexScreen {
  pid: number
  cwd: string
  title: string
  /** Unix time in milliseconds */
  startedAt: number
}

const CLOCK_TOLERANCE = 5000

/** Ids of threads start with the time of their creation. */
const createdAt = (id: string) => Number.parseInt(id.replaceAll('-', '').slice(0, 12), 16)

/**
 * Finds the terminal that shows a thread. The threads run in a shared process, and the terminals only name theirs in
 * the title. Returns null rather than guessing between several.
 */
export function matchCodexScreen (
  thread: Pick<AgentSummary, 'id' | 'cwd' | 'title'>,
  threads: Pick<AgentSummary, 'id' | 'cwd' | 'title'>[],
  screens: CodexScreen[],
): number | null {
  const names = (screen: CodexScreen, { title }: { title: string }) => {
    // Long titles can be cut off.
    const start = screen.title.split(' | ', 1)[0]!.replace(/(…|\.{3})$/, '').trim()
    return start !== '' && (screen.title.includes(title) || title.startsWith(start))
  }
  const named = screens.filter(screen => names(screen, thread))
  const candidates = named.length > 1 ? named.filter(({ cwd }) => cwd === thread.cwd) : named
  if (named.length > 0) {
    const others = threads.filter(other => other.id !== thread.id && other.cwd === thread.cwd && other.title === thread.title)
    return candidates.length === 1 && others.length === 0 ? candidates[0]!.pid : null
  }
  // A new thread has no title yet.
  const here = screens.filter(screen =>
    screen.cwd === thread.cwd && createdAt(thread.id) >= screen.startedAt - CLOCK_TOLERANCE && !threads.some(other => names(screen, other)))
  const alone = threads.filter(other => other.cwd === thread.cwd && !screens.some(screen => names(screen, other))).length === 1
  return here.length === 1 && alone ? here[0]!.pid : null
}

export const codexProvider: AgentProvider = {
  kind: 'codex',
  async list () {
    const rollouts = await openRollouts()
    return Promise.all([...rollouts].map(async ([id, { path }]): Promise<AgentSummary> => {
      const { records, mtimeMs } = await readJsonl(path)
      const thread = queryRow(join(root(), 'state_5.sqlite'), 'select * from threads where id = ?', id)
      const meta = records.find(record => record.type === 'session_meta')?.payload
      return {
        kind: 'codex',
        id,
        title: String(thread?.name || thread?.title || id),
        cwd: String(thread?.cwd || meta?.cwd || ''),
        status: codexStatus(records),
        updatedAt: mtimeMs,
      }
    }))
  },
  async read (id) {
    const path = (await openRollouts()).get(id)?.path
    return path ? codexEntries((await readJsonl(path)).records) : []
  },
  async send (id, text) {
    const rollout = (await openRollouts()).get(id)
    if (!rollout) {throw new SendError('not-running')}
    // Many threads can share one process, so the thread is addressed by id instead of by terminal.
    // The executable of that process is used to match its version.
    const codex = await readlink(`/proc/${rollout.pid}/exe`)
    await execFileAsync(codex, ['queue', `--thread=${id}`, `--message=${text}`], { timeout: 15_000 })
  },
  async screenProcess (id) {
    const [threads, processes] = await Promise.all([codexProvider.list(), terminalProcessesOf('codex')])
    const thread = threads.find(thread => thread.id === id)
    const screens = await Promise.all(processes.map(async process =>
      ({ ...process, title: hostedTerminal(process.pid)?.title() ?? (await paneOf(process.pid))?.title ?? '',
        startedAt: await processStartDate(process.pid),
      })))
    return thread ? matchCodexScreen(thread, threads, screens) : null
  },
}
