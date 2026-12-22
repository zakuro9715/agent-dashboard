import type { AgentKind } from '../../shared/types/agent.ts'
import type { AgentUsage, UsageLimit } from '../../shared/types/usage.ts'
import { execFile } from 'node:child_process'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'
import { codexServerSocket } from './agents/codex.ts'
import { callCodexServer } from './codexServer.ts'
import { ownProcesses } from './proc.ts'

const execFileAsync = promisify(execFile)

const SESSION = 5 * 60
const WEEK = 7 * 24 * 60
const DAY_MS = 24 * 60 * 60 * 1000
const CACHE_MS = 5 * 60 * 1000

/** Parses times such as `Dec 23, 9:20am`, which are in the time zone of this computer. */
function parseResetTime (text: string, now: Date): number | undefined {
  const match = text.match(/^([A-Z][a-z]{2} \d{1,2}), (\d{1,2})(:\d{2})?([ap]m)/)
  if (!match) {return}
  const [, day, hour, minutes = ':00', half] = match
  const inYear = (year: number) => Date.parse(`${day}, ${year} ${hour}${minutes} ${half}`)
  const time = inYear(now.getFullYear())
  const reset = time < now.getTime() - DAY_MS ? inYear(now.getFullYear() + 1) : time
  return Number.isNaN(reset) ? undefined : reset
}

/** Reads the text of Claude's `/usage`, which has no structured form. */
export function claudeLimits (text: string, now = new Date()): UsageLimit[] {
  const lines = text.matchAll(/^Current (session|week)(?: \(([^)]+)\))?: (\d+(?:\.\d+)?)% used(?:.*?resets (.+))?$/gm)
  return [...lines].map(([, window, group, used, reset]) => ({
    group: group === 'all models' ? undefined : group,
    windowMinutes: window === 'session' ? SESSION : WEEK,
    usedPercent: Number(used),
    resetsAt: reset ? parseResetTime(reset, now) : undefined,
  }))
}

interface CodexWindow {
  usedPercent: number
  windowDurationMins: number | null
  resetsAt: number | null
}

interface CodexSnapshot {
  limitName: string | null
  primary: CodexWindow | null
  secondary: CodexWindow | null
}

export interface CodexRateLimits {
  rateLimits: CodexSnapshot
  rateLimitsByLimitId?: Record<string, CodexSnapshot> | null
}

export function codexLimits ({ rateLimits, rateLimitsByLimitId }: CodexRateLimits): UsageLimit[] {
  return Object.values(rateLimitsByLimitId ?? { codex: rateLimits }).flatMap(({ limitName, primary, secondary }) =>
    [primary, secondary].filter(window => window !== null).map(window => ({
      group: limitName ?? undefined,
      windowMinutes: window.windowDurationMins ?? 0,
      usedPercent: window.usedPercent,
      resetsAt: window.resetsAt ? window.resetsAt * 1000 : undefined,
    })))
}

export interface AgyUsage {
  command?: { data?: { groups?: {
    name: string
    buckets: { window: string, remaining_fraction?: number, reset_time?: string }[]
  }[] } }
}

export function agyLimits (usage: AgyUsage): UsageLimit[] {
  return (usage.command?.data?.groups ?? []).flatMap(({ name, buckets }) =>
    buckets.map(bucket => ({
      group: name,
      windowMinutes: bucket.window === 'weekly' ? WEEK : SESSION,
      // The field is left out when nothing remains.
      usedPercent: Math.round((1 - (bucket.remaining_fraction ?? 0)) * 100),
      resetsAt: bucket.reset_time ? Date.parse(bucket.reset_time) : undefined,
    })).toSorted((a, b) => a.windowMinutes - b.windowMinutes))
}

/** Runs `/usage` without a session. It is answered by the tool itself, so no tokens are used. */
async function runUsageCommand (command: string, args: string[] = []) {
  // Claude refuses to start when this variable says that it runs inside of another session.
  const { CLAUDECODE: _, ...env } = process.env
  // A neutral directory, so that no project settings are loaded.
  const run = execFileAsync(command, ['-p', '/usage', '--output-format', 'json', ...args], { cwd: tmpdir(), env, timeout: 30_000 })
  const { pid, stdin } = run.child
  stdin?.end()
  if (pid) {ownProcesses.add(pid)}
  try {
    return JSON.parse((await run).stdout)
  } finally {
    if (pid) {ownProcesses.delete(pid)}
  }
}

const READERS: Record<AgentKind, () => Promise<UsageLimit[]>> = {
  claude: async () => claudeLimits((await runUsageCommand('claude', ['--no-session-persistence'])).result),
  codex: async () => codexLimits(await callCodexServer(codexServerSocket(), 'account/rateLimits/read') as CodexRateLimits),
  agy: async () => agyLimits(await runUsageCommand('agy')),
}

const cache = new Map<AgentKind, { expires: number, usage: Promise<AgentUsage | null> }>()

async function readUsage (kind: AgentKind, previous: AgentUsage | null): Promise<AgentUsage | null> {
  try {
    const limits = await READERS[kind]()
    if (limits.length > 0) {return { kind, limits, updatedAt: Date.now() }}
    console.error(`Found no limits in the usage of ${kind}`)
  } catch (error) {
    // The tool is not installed, or the Codex server is not running.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error(`Failed to read the usage of ${kind}`, error)
    }
  }
  return previous
}

/** Lists the usage of each tool. Reading it starts processes, so results are kept for a while. */
export async function listUsage (): Promise<AgentUsage[]> {
  const usages = await Promise.all((Object.keys(READERS) as AgentKind[]).map(async kind => {
    const cached = cache.get(kind)
    if (cached && cached.expires > Date.now()) {return cached.usage}
    const usage = Promise.resolve(cached?.usage ?? null).then(previous => readUsage(kind, previous))
    cache.set(kind, { expires: Date.now() + CACHE_MS, usage })
    return usage
  }))
  return usages.filter(usage => usage !== null)
}
