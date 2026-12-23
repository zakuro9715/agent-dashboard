export type AgentKind = 'claude' | 'codex' | 'agy'
export type AgentStatus = 'busy' | 'waiting' | 'idle' | 'unknown'

export interface AgentSummary {
  kind: AgentKind
  id: string
  title: string
  cwd: string
  status: AgentStatus
  /** Unix time in milliseconds */
  updatedAt: number
}

export interface ListedAgent extends AgentSummary {
  /** Root of the repository, shared by its worktrees. The working directory outside of repositories. */
  repository: string
}

export interface AgentListResponse {
  agents: ListedAgent[]
  /** Kinds whose local state could not be read */
  errors: AgentKind[]
}

export interface MessageEntry {
  id: string
  type: 'message'
  role: 'user' | 'assistant'
  text: string
  timestamp?: string
}

export interface ToolEntry {
  id: string
  type: 'tool'
  name: string
  summary: string
  input: string
  output?: string
  isError?: boolean
  /** A shell command that the user ran, in the session or from the dashboard */
  byUser?: boolean
  /** Set for commands of the dashboard, which can be stopped */
  running?: boolean
  inputTruncated?: boolean
  outputTruncated?: boolean
  timestamp?: string
}

export type SendFailure =
  | 'invalid-text'
  | 'not-running'
  /** The agent is asking a question that only its terminal can answer */
  | 'waiting'
  /** The agent runs neither in a terminal of the dashboard nor in tmux */
  | 'no-terminal'
  | 'terminal-busy'
  /** The text did not show up in the terminal, so it was not submitted */
  | 'not-accepted'
  | 'failed'

export type StartFailure =
  | 'invalid-directory'
  | 'not-installed'
  /** The session is open in another process, which only ends when asked to */
  | 'running'
  | 'failed'

export type SessionEntry = MessageEntry | ToolEntry

export interface SessionResponse {
  agent: AgentSummary
  entries: SessionEntry[]
  /** Number of older entries left out of `entries` */
  omitted: number
}
