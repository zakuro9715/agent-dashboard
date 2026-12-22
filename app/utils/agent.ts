export const agentKey = (agent: AgentSummary) => `${agent.kind}:${agent.id}`

/** The sort is stable, so agents in the same directory keep the API order (status, then newest). */
export function sortByDirectory<T extends AgentSummary> (agents: T[]): T[] {
  return agents.toSorted((a, b) => a.cwd.localeCompare(b.cwd))
}

/** `iconSize` is in pixels, and makes the drawn shapes equally large despite their different margins. */
export const AGENT_KINDS: Record<AgentKind, { label: string, icon: string, iconSize: number }> = {
  claude: { label: 'Claude Code', icon: 'mdi-asterisk', iconSize: 16 },
  codex: { label: 'Codex', icon: 'mdi-code-braces', iconSize: 16 },
  agy: { label: 'Antigravity', icon: 'mdi-orbit', iconSize: 13 },
}

export const STATUS_STYLES: Record<AgentStatus, { color?: string, icon: string }> = {
  busy: { color: 'info', icon: 'mdi-progress-clock' },
  waiting: { color: 'warning', icon: 'mdi-account-question-outline' },
  idle: { color: 'success', icon: 'mdi-check-circle-outline' },
  unknown: { icon: 'mdi-help-circle-outline' },
}
