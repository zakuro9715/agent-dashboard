export type TerminalServerMessage =
  /** What the terminal showed before this connection */
  | { type: 'replay', data: string }
  | { type: 'output', data: string }
  /** Replaces everything. Only for the screen of an agent, which has its own size */
  | { type: 'screen', cols: number, rows: number, data: string }
  | { type: 'exit' }
  /** The agent has ended, so its directory is unknown */
  | { type: 'not-running' }
  /** The agent has no screen in tmux */
  | { type: 'no-terminal' }
  | { type: 'failed' }

export type TerminalClientMessage =
  | { type: 'input', data: string }
  /** Only for the screen of an agent */
  | { type: 'paste', data: string }
  | { type: 'resize', cols: number, rows: number }
  /** Number of characters of the output that have been shown */
  | { type: 'ack', length: number }
