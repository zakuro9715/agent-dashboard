import type { AgentListResponse, AgentStatus, SessionEntry, SessionResponse } from '../../../shared/types/agent.ts'
import { findRepository } from '../repository.ts'
import { agyProvider } from './agy.ts'
import { claudeProvider } from './claude.ts'
import { codexProvider } from './codex.ts'
import { SendError } from './common.ts'

const providers = [claudeProvider, codexProvider, agyProvider]

const STATUS_ORDER: AgentStatus[] = ['busy', 'waiting', 'idle', 'unknown']
const MAX_ENTRIES = 200
const MAX_TEXT_LENGTH = 20_000
const MAX_SENT_LENGTH = 20_000

export async function listAgents (): Promise<AgentListResponse> {
  const response: AgentListResponse = { agents: [], errors: [] }
  await Promise.all(providers.map(async provider => {
    try {
      const agents = await provider.list()
      response.agents.push(...await Promise.all(agents.map(async agent =>
        ({ ...agent, repository: await findRepository(agent.cwd) }))))
    } catch (error) {
      // The state directory does not exist when the tool is not installed.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {return}
      console.error(`Failed to list ${provider.kind} agents`, error)
      response.errors.push(provider.kind)
    }
  }))
  response.agents.sort((a, b) =>
    STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || b.updatedAt - a.updatedAt)
  return response
}

export function limitEntry (entry: SessionEntry): SessionEntry {
  if (entry.type === 'message') {return entry}
  return {
    ...entry,
    input: entry.input.slice(0, MAX_TEXT_LENGTH),
    output: entry.output?.slice(0, MAX_TEXT_LENGTH),
    inputTruncated: entry.input.length > MAX_TEXT_LENGTH,
    outputTruncated: (entry.output?.length ?? 0) > MAX_TEXT_LENGTH,
  }
}

/** Returns null unless the agent is running, so ids from requests never reach the file system. */
export async function readAgentSession (kind: string, id: string): Promise<SessionResponse | null> {
  const provider = providers.find(provider => provider.kind === kind)
  const agent = (await provider?.list())?.find(agent => agent.id === id)
  if (!provider || !agent) {return null}
  const entries = await provider.read(agent.id)
  return {
    agent,
    entries: entries.slice(-MAX_ENTRIES).map(entry => limitEntry(entry)),
    omitted: Math.max(0, entries.length - MAX_ENTRIES),
  }
}

/** Returns the text to send, without trailing blanks. Control characters could act as keys in a terminal. */
export function sendableText (text: unknown): string {
  const value = typeof text === 'string' ? text.replace(/\r\n?/g, '\n').trim() : ''
  // eslint-disable-next-line no-control-regex
  if (!value || value.length > MAX_SENT_LENGTH || /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/.test(value)) {
    throw new SendError('invalid-text')
  }
  return value
}

/** Sends a message, or runs a shell command when the text starts with `!` as in the agents' own inputs. */
export async function sendToAgent (kind: string, id: string, text: unknown): Promise<void> {
  const value = sendableText(text)
  const command = value.startsWith('!') ? sendableText(value.slice(1)) : null
  const provider = providers.find(provider => provider.kind === kind)
  const agent = (await provider?.list())?.find(agent => agent.id === id)
  if (!provider || !agent) {throw new SendError('not-running')}
  if (agent.status === 'waiting') {throw new SendError('waiting')}
  try {
    await (command === null ? provider.send(agent.id, value) : provider.runShell(agent.id, command))
  } catch (error) {
    if (error instanceof SendError) {throw error}
    console.error(`Failed to send to a ${kind} agent`, error)
    throw new SendError('failed', { cause: error })
  }
}
