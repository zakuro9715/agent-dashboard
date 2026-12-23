import type { TerminalClientMessage, TerminalServerMessage } from '../../shared/types/terminal.ts'
import { spawn } from '@lydell/node-pty'
import serializeAddon from '@xterm/addon-serialize'
import headless from '@xterm/headless'
import { pastedText, shellEnvironment } from './shell.ts'

const SCROLLBACK = 5000
/** The program is paused while a viewer is this many characters behind, and continues at the lower limit. */
const MAX_BEHIND = 1_000_000
const MIN_BEHIND = 200_000

type Send = (message: TerminalServerMessage) => void

export interface TerminalView {
  receive: (message: TerminalClientMessage) => void
  /** Returns whether nobody else is watching. The program keeps running. */
  detach: () => boolean
}

export interface Terminal {
  pid: number
  /** The title that the program has set */
  title: () => string
  /** The text on the screen */
  capture: () => Promise<string>
  paste: (text: string) => void
  write: (data: string) => void
  attach: (send: Send) => TerminalView
  close: () => void
}

const isSize = (value: unknown) => Number.isInteger(value) && Number(value) > 0 && Number(value) <= 1000

/** Runs a program in a terminal of the dashboard, whether or not somebody is watching. */
export function createTerminal (
  { command, args = [], cwd, env }: { command: string, args?: string[], cwd: string, env: NodeJS.ProcessEnv },
  onExit: () => void,
): Terminal {
  const pty = spawn(command, args, { name: 'xterm-256color', cwd, env: { ...env, COLORTERM: 'truecolor' } })
  // Knows what is on the screen, and answers the program when it asks for the state of its terminal.
  const screen = new headless.Terminal({ cols: pty.cols, rows: pty.rows, scrollback: SCROLLBACK, allowProposedApi: true })
  const serializer = new serializeAddon.SerializeAddon()
  screen.loadAddon(serializer)
  screen.onData(data => pty.write(data))
  let title = ''
  screen.onTitleChange(value => {
    title = value
  })
  // The serializer leaves out these modes: a hidden cursor, and how the mouse is reported.
  const modes = new Map<number, boolean>([[25, true], [1006, false], [1016, false]])
  for (const [final, enabled] of [['h', true], ['l', false]] as const) {
    screen.parser.registerCsiHandler({ prefix: '?', final }, params => {
      for (const mode of params.flat()) {
        if (modes.has(mode)) {modes.set(mode, enabled)}
      }
      return false
    })
  }

  /** How many characters each viewer has yet to show. The emulator above counts as one too. */
  const behind = new Map<unknown, number>([[screen, 0]])
  const viewers = new Set<Send>()
  let paused = false
  let ended = false

  function addBehind (viewer: unknown, length: number) {
    const current = behind.get(viewer)
    if (current === undefined) {return}
    behind.set(viewer, Math.max(0, current + length))
    updateFlow()
  }

  function updateFlow () {
    if (ended) {return}
    const most = Math.max(...behind.values())
    if (!paused && most > MAX_BEHIND) {
      paused = true
      pty.pause()
    } else if (paused && most < MIN_BEHIND) {
      paused = false
      pty.resume()
    }
  }

  pty.onData(data => {
    addBehind(screen, data.length)
    screen.write(data, () => addBehind(screen, -data.length))
    for (const send of viewers) {
      addBehind(send, data.length)
      send({ type: 'output', data })
    }
  })
  pty.onExit(() => {
    ended = true
    onExit()
    for (const send of viewers) {send({ type: 'exit' })}
    viewers.clear()
  })

  /** Runs once the emulator has processed all output so far. */
  const settled = () => new Promise<void>(resolve => {
    screen.write('', resolve)
  })

  function write (data: string) {
    if (!ended) {pty.write(data)}
  }

  function paste (text: string) {
    const safe = pastedText(text)
    write(screen.modes.bracketedPasteMode ? `\u001B[200~${safe}\u001B[201~` : safe.replaceAll('\n', '\r'))
  }

  return {
    pid: pty.pid,
    title: () => title,
    async capture () {
      await settled()
      const { active } = screen.buffer
      return Array.from({ length: screen.rows }, (_, row) => active.getLine(active.baseY + row)?.translateToString(true) ?? '').join('\n')
    },
    paste,
    write,
    attach (viewer) {
      // Output from now on has to follow the replay, which has to wait for the output before.
      let held: TerminalServerMessage[] | null = []
      const send: Send = message => {
        if (held) {held.push(message)} else {viewer(message)}
      }
      viewers.add(send)
      behind.set(send, 0)
      settled().then(() => {
        const messages = held ?? []
        held = null
        if (!behind.has(send)) {return}
        const data = serializer.serialize() + [...modes].map(([mode, enabled]) => `\u001B[?${mode}${enabled ? 'h' : 'l'}`).join('')
        viewer({ type: 'replay', cols: screen.cols, rows: screen.rows, data })
        for (const message of messages) {viewer(message)}
      })
      return {
        receive (message) {
          if (ended || !behind.has(send)) {return}
          if (message.type === 'input' && typeof message.data === 'string') {
            write(message.data)
          } else if (message.type === 'paste' && typeof message.data === 'string') {
            paste(message.data)
          } else if (message.type === 'resize' && isSize(message.cols) && isSize(message.rows)) {
            pty.resize(message.cols, message.rows)
            screen.resize(message.cols, message.rows)
          } else if (message.type === 'ack' && Number.isFinite(message.length)) {
            addBehind(send, -message.length)
          }
        },
        detach () {
          viewers.delete(send)
          behind.delete(send)
          updateFlow()
          return viewers.size === 0
        },
      }
    },
    close: () => pty.kill(),
  }
}

/** Shells opened from the dashboard, by agent. They stay open until they exit or the server ends. */
const shells = new Map<string, Terminal>()

/** Shows the shell of an agent, which starts one in the directory unless it is open already. */
export function viewShell (agent: string, cwd: string, send: Send): TerminalView {
  let shell = shells.get(agent)
  if (!shell) {
    shell = createTerminal({
      command: process.env.SHELL || '/bin/sh',
      cwd,
      env: shellEnvironment(process.env, process.cwd()),
    }, () => shells.delete(agent))
    shells.set(agent, shell)
  }
  return shell.attach(send)
}

export function closeShell (agent: string): void {
  shells.get(agent)?.close()
}

export function closeAllShells (): void {
  for (const shell of shells.values()) {shell.close()}
}
