export const agentKey = (agent: AgentSummary) => `${agent.kind}:${agent.id}`

export const AGENT_KINDS: Record<AgentKind, { label: string, icon: string }> = {
  claude: { label: 'Claude Code', icon: 'mdi-asterisk' },
  codex: { label: 'Codex', icon: 'mdi-code-braces' },
  agy: { label: 'Antigravity', icon: 'mdi-orbit' },
}

export const STATUS_STYLES: Record<AgentStatus, { color?: string, icon: string }> = {
  busy: { color: 'info', icon: 'mdi-progress-clock' },
  waiting: { color: 'warning', icon: 'mdi-account-question-outline' },
  idle: { color: 'success', icon: 'mdi-check-circle-outline' },
  unknown: { icon: 'mdi-help-circle-outline' },
}
