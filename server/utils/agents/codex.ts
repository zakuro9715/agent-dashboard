import type { AgentStatus, AgentSummary, SessionEntry, ToolEntry } from '../../../shared/types/agent.ts'
import type {JsonRecord} from '../jsonl.ts';
import type { AgentProvider } from './common.ts'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {  readJsonl } from '../jsonl.ts'
import { openFilesOf } from '../proc.ts'
import { queryRow } from '../sqlite.ts'
import { contentText, formatInput, summarizeInput } from './common.ts'

const root = () => process.env.CODEX_HOME || join(homedir(), '.codex')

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

async function openRollouts (): Promise<Map<string, string>> {
  const sessions = join(root(), 'sessions/')
  const rollouts = new Map<string, string>()
  for (const path of await openFilesOf('codex')) {
    const id = path.startsWith(sessions) && path.match(ROLLOUT)?.[1]
    if (id) {rollouts.set(id, path)}
  }
  return rollouts
}

export const codexProvider: AgentProvider = {
  kind: 'codex',
  async list () {
    const rollouts = await openRollouts()
    return Promise.all([...rollouts].map(async ([id, path]): Promise<AgentSummary> => {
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
    const path = (await openRollouts()).get(id)
    return path ? codexEntries((await readJsonl(path)).records) : []
  },
}
