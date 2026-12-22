import type { AgentKind, AgentSummary, SendFailure, SessionEntry, ToolEntry } from '../../../shared/types/agent.ts'

export interface AgentProvider {
  kind: AgentKind
  list: () => Promise<AgentSummary[]>
  read: (id: string) => Promise<SessionEntry[]>
  /** Submits text as if the user typed it. Throws a SendError when it was not submitted. */
  send: (id: string, text: string) => Promise<void>
  /** Runs a shell command in the session, outside of the agent's sandbox and permissions. */
  runShell: (id: string, command: string) => Promise<void>
}

export class SendError extends Error {
  readonly reason: SendFailure

  constructor (reason: SendFailure, options?: ErrorOptions) {
    super(`Could not send to the agent: ${reason}`, options)
    this.reason = reason
  }
}

const SUMMARY_LENGTH = 160
const SUMMARY_KEYS = [
  'description', 'toolSummary', 'command', 'cmd', 'CommandLine', 'file_path', 'Path',
  'pattern', 'query', 'url', 'prompt', 'Prompt', 'title', 'reason',
]

export function shellEntry (base: { id: string, timestamp?: string }, command: string): ToolEntry {
  return { ...base, type: 'tool', name: '!', summary: summarizeInput(command), input: command, byUser: true }
}

export function formatInput (input: unknown): string {
  if (typeof input !== 'string') {return JSON.stringify(input ?? {}, null, 2)}
  try {
    return JSON.stringify(JSON.parse(input), null, 2)
  } catch {
    return input
  }
}

export function summarizeInput (input: unknown): string {
  let value = input
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      // plain text input
    }
  }
  let text = typeof value === 'string' ? value : ''
  if (value && typeof value === 'object') {
    const fields = value as Record<string, unknown>
    const key = SUMMARY_KEYS.find(name => typeof fields[name] === 'string' && fields[name])
    text = key ? fields[key] as string : ''
  }
  return text.replace(/\s+/g, ' ').trim().slice(0, SUMMARY_LENGTH)
}

/** Joins the text parts of a content value, naming the parts that have no text. */
export function contentText (content: unknown): string {
  if (typeof content === 'string') {return content}
  if (!Array.isArray(content)) {return content == null ? '' : JSON.stringify(content, null, 2)}
  return content
    .map(part => typeof part === 'string' ? part : part?.text ?? `[${part?.type ?? 'unknown'}]`)
    .join('\n')
}
