import type { AgentKind, AgentListResponse, AgentStatus, AgentSummary, SessionEntry, SessionResponse } from '../../../shared/types/agent.ts'
import type { Terminal } from '../terminal.ts'
import type { Pane } from '../tmux.ts'
import type { AgentProvider } from './common.ts'
import { setTimeout as sleep } from 'node:timers/promises'
import { checkDirectory, currentId, hostAgent, hostedAgents, pendingSummary, StartError } from '../agentHost.ts'
import { processStartTime } from '../proc.ts'
import { findRepository } from '../repository.ts'
import { sendToTerminal } from '../sendText.ts'
import { commandEntries, mergeCommands, runCommand } from '../shell.ts'
import { paneOf } from '../tmux.ts'
import { agyProvider } from './agy.ts'
import { claudeProvider } from './claude.ts'
import { codexProvider } from './codex.ts'
import { SendError } from './common.ts'

const providers = [claudeProvider, codexProvider, agyProvider]
const findProvider = (kind: unknown) => providers.find(provider => provider.kind === kind)

/** Lists the agents of one kind, including those in the dashboard that have no session yet. */
async function listKind (provider: AgentProvider): Promise<AgentSummary[]> {
  const hosted = hostedAgents(provider.kind)
  const agents = await provider.list().catch(error => {
    // The state directory does not exist before the tool was used for the first time.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {return []}
    throw error
  })
  const pending = await Promise.all(hosted.map(async host => {
    if (agents.some(({ id }) => id === host.id)) {return []}
    for (const { id } of agents) {
      if (await provider.screenProcess(id).catch(() => null) === host.terminal.pid) {
        host.id = id
        return []
      }
    }
    return [pendingSummary(host)]
  }))
  return [...agents, ...pending.flat()]
}

const STATUS_ORDER: AgentStatus[] = ['busy', 'waiting', 'idle', 'unknown']
const MAX_ENTRIES = 200
const MAX_TEXT_LENGTH = 20_000
const MAX_SENT_LENGTH = 20_000

export async function listAgents (): Promise<AgentListResponse> {
  const response: AgentListResponse = { agents: [], errors: [] }
  await Promise.all(providers.map(async provider => {
    try {
      const agents = await listKind(provider)
      response.agents.push(...await Promise.all(agents.map(async agent =>
        ({ ...agent, repository: await findRepository(agent.cwd) }))))
    } catch (error) {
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

export async function findAgent (kind: string, id: string): Promise<AgentSummary | undefined> {
  const provider = findProvider(kind)
  const agents = provider ? await listKind(provider) : []
  return agents.find(agent => agent.id === currentId(kind, id))
}

type AgentScreen = { terminal: Terminal } | { pid: number, pane: Pane }

/** Finds the terminal that shows a running agent, in the dashboard or in tmux. */
export async function findAgentScreen ({ kind, id }: AgentSummary): Promise<AgentScreen | null> {
  const host = hostedAgents(kind).find(host => pendingSummary(host).id === id)
  if (host) {return { terminal: host.terminal }}
  const pid = await findProvider(kind)?.screenProcess(id)
  const pane = pid ? await paneOf(pid) : null
  return pid && pane ? { pid, pane } : null
}

const EXIT_TIMEOUT = 10_000

/** Ends the process that has a session open, and waits until it is gone. */
async function endProcess (pid: number): Promise<void> {
  const startTime = await processStartTime(pid)
  if (startTime === null) {return}
  process.kill(pid, 'SIGTERM')
  const deadline = Date.now() + EXIT_TIMEOUT
  while (await processStartTime(pid) === startTime) {
    if (Date.now() > deadline) {throw new StartError('running')}
    await sleep(100)
  }
}

const SESSION_ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/

/** Starts an agent in a terminal of the dashboard, or continues a session there. */
export async function startAgent (
  { kind, cwd, resume, takeover }: Record<string, unknown>,
): Promise<{ kind: AgentKind, id: string }> {
  const provider = findProvider(kind)
  if (!provider || (resume !== undefined && !(typeof resume === 'string' && SESSION_ID.test(resume)))) {
    throw new StartError('failed')
  }
  const directory = await checkDirectory(cwd)
  const running = resume ? await findAgent(provider.kind, resume) : undefined
  if (running) {
    const screen = await findAgentScreen(running)
    if (screen) {throw new StartError('running')}
    // Several terminals can show the same thread of Codex. The others would get into each other's way.
    if (provider.kind !== 'codex') {
      const pid = await provider.screenProcess(running.id)
      if (takeover !== true || !pid) {throw new StartError('running')}
      await endProcess(pid)
    }
  }
  return { kind: provider.kind, id: await hostAgent(provider.kind, directory, resume) }
}

/** Returns null unless the agent is running, so ids from requests never reach the file system. */
export async function readAgentSession (kind: string, id: string): Promise<SessionResponse | null> {
  const agent = await findAgent(kind, id)
  if (!agent) {return null}
  const entries = mergeCommands(await findProvider(kind)!.read(agent.id), commandEntries(`${kind}:${agent.id}`))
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

/**
 * Sends a message. Text that starts with `!` runs as a shell command in the agent's directory instead. The agent
 * does not take part in that, so it also works while the agent is busy or waiting.
 */
export async function sendToAgent (kind: string, id: string, text: unknown): Promise<void> {
  const value = sendableText(text)
  const command = value.startsWith('!') ? sendableText(value.slice(1)) : null
  const agent = await findAgent(kind, id)
  if (!agent) {throw new SendError('not-running')}
  if (command === null && agent.status === 'waiting') {throw new SendError('waiting')}
  try {
    if (command !== null) {
      await runCommand(`${kind}:${agent.id}`, agent.cwd, command)
      return
    }
    const host = hostedAgents(kind).find(host => pendingSummary(host).id === agent.id)
    await (host ? sendToTerminal(host.terminal.pid, value) : findProvider(kind)!.send(agent.id, value))
  } catch (error) {
    if (error instanceof SendError) {throw error}
    console.error(`Failed to send to a ${kind} agent`, error)
    throw new SendError('failed', { cause: error })
  }
}
