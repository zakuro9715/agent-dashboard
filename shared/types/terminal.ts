export type TerminalServerMessage =
  /** What the terminal showed before this connection. The size can change from here on */
  | { type: 'replay', cols: number, rows: number, data: string }
  | { type: 'output', data: string }
  /** Replaces everything. The size is up to another terminal */
  | { type: 'screen', cols: number, rows: number, data: string }
  | { type: 'exit' }
  /** The agent has ended, so its directory is unknown */
  | { type: 'not-running' }
  /** The agent runs in a terminal that cannot be shown */
  | { type: 'no-terminal' }
  | { type: 'failed' }

export type TerminalClientMessage =
  | { type: 'input', data: string }
  | { type: 'paste', data: string }
  | { type: 'resize', cols: number, rows: number }
  /** Number of characters of the output that have been shown */
  | { type: 'ack', length: number }
