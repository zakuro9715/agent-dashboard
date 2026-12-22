import type { AgentStatus, AgentSummary, SessionEntry, ToolEntry } from '../../../shared/types/agent.ts'
import type {JsonRecord} from '../jsonl.ts';
import type { AgentProvider } from './common.ts'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {  readJsonl } from '../jsonl.ts'
import { openFilesOf } from '../proc.ts'
import { queryRow } from '../sqlite.ts'
import { sendToTerminal } from '../tmux.ts'
import { formatInput, SendError, summarizeInput } from './common.ts'

const root = () => join(homedir(), '.gemini/antigravity-cli')

/** Tools that stay pending until the user answers. */
const USER_TOOLS = new Set(['ask_question', 'exit_plan_mode'])

export function agyStatus (records: JsonRecord[]): AgentStatus {
  const last = records.findLast(record => record.type !== 'CHECKPOINT')
  if (!last || last.status === 'CANCELED') {return 'idle'}
  if (last.type !== 'PLANNER_RESPONSE') {return 'busy'}
  const calls: JsonRecord[] = last.tool_calls ?? []
  if (calls.some(call => USER_TOOLS.has(call.name))) {return 'waiting'}
  return calls.length > 0 || last.status === 'RUNNING' ? 'busy' : 'idle'
}

export function agyEntries (records: JsonRecord[]): SessionEntry[] {
  const entries: SessionEntry[] = []
  // Results carry no call id. They follow their calls in the same order.
  let pending: ToolEntry[] = []

  for (const [index, record] of records.entries()) {
    const base = { id: String(index), timestamp: record.created_at }
    const content: string = record.content ?? ''

    if (record.type === 'USER_INPUT') {
      const text = (content.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/)?.[1] ?? content).trim()
      if (text) {entries.push({ ...base, type: 'message', role: 'user', text })}
    } else if (record.type === 'PLANNER_RESPONSE') {
      if (content.trim()) {entries.push({ ...base, type: 'message', role: 'assistant', text: content.trim() })}
      pending = (record.tool_calls ?? []).map((call: JsonRecord, callIndex: number): ToolEntry => ({
        ...base,
        id: `${index}-${callIndex}`,
        type: 'tool',
        name: call.name,
        summary: summarizeInput(call.args),
        input: formatInput(call.args),
      }))
      entries.push(...pending)
    } else if (record.source === 'MODEL') {
      const tool = pending.shift()
      if (!tool) {continue}
      tool.output = content
      tool.isError = record.status === 'ERROR' || record.status === 'INVALID'
    }
  }
  return entries
}

function transcriptPath (id: string) {
  return join(root(), 'brain', id, '.system_generated/logs/transcript_full.jsonl')
}

function workspacePath (uris: unknown): string {
  try {
    return fileURLToPath(JSON.parse(String(uris))[0])
  } catch {
    return ''
  }
}

/** Process ids of the running conversations. */
async function runningConversations (): Promise<Map<string, number>> {
  const presence = join(root(), 'presence/')
  const locks = (await openFilesOf('agy'))
    .filter(({ path }) => path.startsWith(presence) && path.endsWith('.lock'))
  return new Map(locks.map(({ pid, path }) => [path.slice(presence.length, -'.lock'.length), pid]))
}

async function processOf (id: string): Promise<number> {
  const pid = (await runningConversations()).get(id)
  if (pid === undefined) {throw new SendError('not-running')}
  return pid
}

export const agyProvider: AgentProvider = {
  kind: 'agy',
  async list () {
    const ids = [...(await runningConversations()).keys()]
    return Promise.all(ids.map(async (id): Promise<AgentSummary> => {
      // A new conversation has no transcript until the first prompt.
      const { records, mtimeMs } = await readJsonl(transcriptPath(id)).catch(() => ({ records: [], mtimeMs: 0 }))
      const row = queryRow(
        join(root(), 'conversation_summaries.db'),
        'select title, workspace_uris from conversation_summaries where conversation_id = ?',
        id,
      )
      return {
        kind: 'agy',
        id,
        title: String(row?.title || id),
        cwd: workspacePath(row?.workspace_uris),
        status: agyStatus(records),
        updatedAt: mtimeMs,
      }
    }))
  },
  async read (id) {
    const transcript = await readJsonl(transcriptPath(id)).catch(() => null)
    return transcript ? agyEntries(transcript.records) : []
  },
  async send (id, text) {
    await sendToTerminal(await processOf(id), text)
  },
  async runShell (id, command) {
    await sendToTerminal(await processOf(id), command, { shell: true })
  },
}
