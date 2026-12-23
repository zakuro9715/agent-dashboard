export type TerminalServerMessage =
  /** What the terminal showed before this connection */
  | { type: 'replay', data: string }
  | { type: 'output', data: string }
  | { type: 'exit' }
  /** The agent has ended, so its directory is unknown */
  | { type: 'not-running' }
  | { type: 'failed' }

export type TerminalClientMessage =
  | { type: 'input', data: string }
  | { type: 'resize', cols: number, rows: number }
  /** Number of characters of the output that have been shown */
  | { type: 'ack', length: number }
