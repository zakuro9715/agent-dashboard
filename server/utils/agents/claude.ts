import type { AgentStatus, AgentSummary, SessionEntry, ToolEntry } from '../../../shared/types/agent.ts'
import type {JsonRecord} from '../jsonl.ts';
import type { AgentProvider } from './common.ts'
import { access, readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {  readJsonl } from '../jsonl.ts'
import { ownProcesses, processStartTime } from '../proc.ts'
import { sendToTerminal } from '../tmux.ts'
import { contentText, formatInput, SendError, shellEntry, summarizeInput } from './common.ts'

const root = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')

const KNOWN_STATUSES: AgentStatus[] = ['busy', 'waiting', 'idle']

export function claudeStatus (status: unknown): AgentStatus {
  return KNOWN_STATUSES.find(known => known === status) ?? 'unknown'
}

function unescapeHtml (text: string) {
  return text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', '\'').replaceAll('&amp;', '&')
}

/** Output of a shell command that the user ran. Unlike the command, it is escaped. */
function shellOutput (text: string): string | null {
  const streams = [...text.matchAll(/<bash-(stdout|stderr)>([\s\S]*?)<\/bash-\1>/g)]
  return streams.length > 0 ? unescapeHtml(streams.map(stream => stream[2]).filter(Boolean).join('\n')) : null
}

/** Turns slash command markup into what the user typed, and drops command output. */
function userText (text: string): string {
  const command = text.match(/<command-name>([\s\S]*?)<\/command-name>/)?.[1]
  if (command) {
    const args = text.match(/<command-args>([\s\S]*?)<\/command-args>/)?.[1] ?? ''
    return `${command} ${args}`.trim()
  }
  return text
    .replace(/<(system-reminder|local-command-[a-z]+)>[\s\S]*?<\/\1>/g, '')
    .trim()
}

export function claudeEntries (records: JsonRecord[]): SessionEntry[] {
  const entries: SessionEntry[] = []
  const tools = new Map<string, ToolEntry>()
  let shell: ToolEntry | null = null

  for (const [index, record] of records.entries()) {
    const role = record.type
    if ((role !== 'user' && role !== 'assistant') || record.isMeta || record.isSidechain) {continue}
    const content = record.message?.content
    const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : content
    if (!Array.isArray(blocks)) {continue}

    for (const [blockIndex, block] of blocks.entries()) {
      const base = { id: `${index}-${blockIndex}`, timestamp: record.timestamp }
      switch (block.type) {
      case 'text': 
      case 'image': {
        const raw = block.type === 'image' ? '[image]' : block.text ?? ''
        if (role === 'user') {
          const command = raw.match(/^<bash-input>([\s\S]*)<\/bash-input>$/)?.[1]
          if (command !== undefined) {
            shell = shellEntry(base, command)
            entries.push(shell)
            continue
          }
          const output = raw.startsWith('<bash-std') ? shellOutput(raw) : null
          if (output !== null) {
            if (shell) {shell.output = output}
            shell = null
            continue
          }
        }
        const text = role === 'user' ? userText(raw) : raw.trim()
        if (text) {entries.push({ ...base, type: 'message', role, text })}
      
      break;
      }
      case 'tool_use': {
        const tool: ToolEntry = {
          ...base,
          type: 'tool',
          name: block.name,
          summary: summarizeInput(block.input),
          input: formatInput(block.input),
        }
        tools.set(block.id, tool)
        entries.push(tool)
      
      break;
      }
      case 'tool_result': {
        const tool = tools.get(block.tool_use_id)
        if (!tool) {continue}
        tool.output = contentText(block.content)
        tool.isError = block.is_error === true
      
      break;
      }
      // No default
      }
    }
  }
  return entries
}

async function findTranscript (id: string): Promise<string | null> {
  const projects = join(root(), 'projects')
  for (const project of await readdir(projects)) {
    const path = join(projects, project, `${id}.jsonl`)
    if (await access(path).then(() => true, () => false)) {return path}
  }
  return null
}

interface ClaudeSession {
  pid: number
  summary: AgentSummary
}

async function readSession (path: string): Promise<ClaudeSession | null> {
  let session: JsonRecord
  try {
    session = JSON.parse(await readFile(path, 'utf8'))
  } catch {
    // removed or being rewritten
    return null
  }
  const startTime = await processStartTime(session.pid)
  // A different start time means that the pid was reused by another process.
  if (!startTime || (session.procStart && String(session.procStart) !== startTime)) {return null}
  return {
    pid: session.pid,
    summary: {
      kind: 'claude',
      id: session.sessionId,
      title: session.name || session.sessionId,
      cwd: session.cwd ?? '',
      status: claudeStatus(session.status),
      updatedAt: session.updatedAt ?? session.startedAt ?? 0,
    },
  }
}

async function runningSessions (): Promise<ClaudeSession[]> {
  const dir = join(root(), 'sessions')
  const files = (await readdir(dir)).filter(name => /^\d+\.json$/.test(name))
  const sessions = await Promise.all(files.map(name => readSession(join(dir, name))))
  return sessions.filter(session => session !== null).filter(({ pid }) => !ownProcesses.has(pid))
}

async function processOf (id: string): Promise<number> {
  const session = (await runningSessions()).find(({ summary }) => summary.id === id)
  if (!session) {throw new SendError('not-running')}
  return session.pid
}

export const claudeProvider: AgentProvider = {
  kind: 'claude',
  async list () {
    return (await runningSessions()).map(session => session.summary)
  },
  async read (id) {
    const path = await findTranscript(id)
    return path ? claudeEntries((await readJsonl(path)).records) : []
  },
  async send (id, text) {
    await sendToTerminal(await processOf(id), text)
  },
  async runShell (id, command) {
    await sendToTerminal(await processOf(id), command, { shell: true })
  },
}
