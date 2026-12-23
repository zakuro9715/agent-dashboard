import type { TerminalClientMessage, TerminalServerMessage } from '../../shared/types/terminal.ts'
import { spawn } from '@lydell/node-pty'
import { shellEnvironment } from './shell.ts'

const MAX_REPLAY_LENGTH = 200_000
/** The program is paused while a viewer is this many characters behind, and continues at the lower limit. */
const MAX_BEHIND = 1_000_000
const MIN_BEHIND = 200_000

type Send = (message: TerminalServerMessage) => void

interface Terminal {
  attach: (send: Send) => TerminalView
  close: () => void
}

export interface TerminalView {
  receive: (message: TerminalClientMessage) => void
  /** Returns whether nobody else is watching. The shell keeps running. */
  detach: () => boolean
}

/** Shells opened from the dashboard, by agent. They stay open until they exit or the server ends. */
const terminals = new Map<string, Terminal>()

const isSize = (value: unknown) => Number.isInteger(value) && Number(value) > 0 && Number(value) <= 1000

function createTerminal (cwd: string, onExit: () => void): Terminal {
  const pty = spawn(process.env.SHELL || '/bin/sh', [], {
    name: 'xterm-256color',
    cwd,
    env: { ...shellEnvironment(process.env, process.cwd()), COLORTERM: 'truecolor' },
  })
  const behind = new Map<Send, number>()
  let replay = ''
  let paused = false

  function updateFlow () {
    const most = Math.max(0, ...behind.values())
    if (!paused && most > MAX_BEHIND) {
      paused = true
      pty.pause()
    } else if (paused && most < MIN_BEHIND) {
      paused = false
      pty.resume()
    }
  }

  pty.onData(data => {
    replay += data
    if (replay.length > MAX_REPLAY_LENGTH * 2) {
      // Starts at a line, as the cut could be inside of an escape sequence.
      replay = replay.slice(-MAX_REPLAY_LENGTH)
      replay = replay.slice(replay.indexOf('\n') + 1)
    }
    for (const [send, length] of behind) {
      behind.set(send, length + data.length)
      send({ type: 'output', data })
    }
    updateFlow()
  })
  pty.onExit(() => {
    onExit()
    for (const send of behind.keys()) {send({ type: 'exit' })}
    behind.clear()
  })

  return {
    attach (send) {
      send({ type: 'replay', data: replay })
      behind.set(send, 0)
      return {
        receive (message) {
          if (!behind.has(send)) {return}
          if (message.type === 'input' && typeof message.data === 'string') {
            pty.write(message.data)
          } else if (message.type === 'resize' && isSize(message.cols) && isSize(message.rows)) {
            pty.resize(message.cols, message.rows)
          } else if (message.type === 'ack' && Number.isFinite(message.length)) {
            behind.set(send, Math.max(0, behind.get(send)! - message.length))
            updateFlow()
          }
        },
        detach () {
          behind.delete(send)
          updateFlow()
          return behind.size === 0
        },
      }
    },
    close: () => pty.kill(),
  }
}

/** Shows the terminal of an agent, which starts a shell in the directory unless one is open already. */
export function viewTerminal (agent: string, cwd: string, send: Send): TerminalView {
  let terminal = terminals.get(agent)
  if (!terminal) {
    terminal = createTerminal(cwd, () => terminals.delete(agent))
    terminals.set(agent, terminal)
  }
  return terminal.attach(send)
}

export function closeTerminal (agent: string): void {
  terminals.get(agent)?.close()
}

export function closeAllTerminals (): void {
  for (const terminal of terminals.values()) {terminal.close()}
}
