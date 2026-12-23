import type { TerminalServerMessage } from '../../shared/types/terminal.ts'
import type { TerminalView } from './terminal.ts'
import type { Pane } from './tmux.ts'
import { spawn } from 'node:child_process'
import { StringDecoder } from 'node:string_decoder'
import { processStartTime } from './proc.ts'
import { pasteIntoPane } from './tmux.ts'
import { controlParser, drawSnapshot, snapshotCommands } from './tmuxControl.ts'

const CHECK_INTERVAL = 2000
/** tmux limits the length of a command. */
const MAX_KEYS = 500

/**
 * Shows the pane of an agent and types into it. This attaches to tmux in its control mode, which sends the output of
 * the pane as is. The user's own terminals keep their size and their current window.
 */
export function viewAgentScreen (pid: number, pane: Pane, send: (message: TerminalServerMessage) => void): TerminalView {
  // Without TMUX, as tmux refuses to attach from inside of itself.
  const { TMUX: _, TMUX_PANE: __, ...env } = process.env
  const client = spawn('tmux', ['-S', pane.socket, '-u', '-C', 'attach-session', '-E', '-f', 'ignore-size', '-t', pane.session], {
    env,
    stdio: ['pipe', 'pipe', 'ignore'],
  })
  let closed = false
  let decoder = new StringDecoder()
  /** What to do with the results of the commands that were sent */
  const waiting: ((result: { ok: boolean, lines: Buffer[] }) => void)[] = []
  let snapshots = 0
  let typing = Promise.resolve()

  function close (message?: TerminalServerMessage) {
    if (closed) {return}
    closed = true
    clearInterval(check)
    // tmux detaches the client when its input ends.
    client.stdin.end()
    if (message) {send(message)}
  }

  function run (command: string, onResult: typeof waiting[number] = () => {}) {
    if (closed) {return}
    waiting.push(onResult)
    client.stdin.write(`${command}\n`)
  }

  function showSnapshot () {
    snapshots++
    const results: Buffer[][] = []
    const commands = snapshotCommands(pane.id)
    let failed = false
    for (const [index, command] of commands.entries()) {
      run(command, ({ ok, lines }) => {
        failed ||= !ok
        results.push(lines)
        if (index < commands.length - 1) {return}
        snapshots--
        if (failed) {
          close({ type: 'exit' })
        } else if (snapshots === 0) {
          decoder = new StringDecoder()
          send({ type: 'screen', ...drawSnapshot(results) })
        }
      })
    }
  }

  const parse = controlParser({
    output (id, data) {
      // A snapshot contains the output before it.
      if (id === pane.id && snapshots === 0 && !closed) {send({ type: 'output', data: decoder.write(data) })}
    },
    result: result => waiting.shift()?.(result),
    notice (name) {
      // The pane may have another size, or be gone.
      if (['%layout-change', '%window-close', '%unlinked-window-close'].includes(name)) {showSnapshot()}
    },
  })
  client.stdout.on('data', parse)
  client.stdin.on('error', () => {})
  client.on('error', error => {
    console.error('Failed to start tmux', error)
    close({ type: 'failed' })
  })
  client.on('exit', () => close({ type: 'exit' }))

  // The pane goes back to the user's shell when the agent ends.
  let startTime: string | null = null
  const check = setInterval(async () => {
    const current = await processStartTime(pid)
    startTime ??= current
    if (current === null || current !== startTime) {close({ type: 'exit' })}
  }, CHECK_INTERVAL)

  showSnapshot()

  function type (data: string) {
    const bytes = [...Buffer.from(data)].map(byte => byte.toString(16).padStart(2, '0'))
    // In copy mode, tmux would take the keys.
    run(`copy-mode -q -t ${pane.id}`)
    for (let start = 0; start < bytes.length; start += MAX_KEYS) {
      run(`send-keys -t ${pane.id} -H ${bytes.slice(start, start + MAX_KEYS).join(' ')}`)
    }
  }

  return {
    receive (message) {
      if (closed || !('data' in message) || typeof message.data !== 'string' || !message.data) {return}
      const { type: kind, data } = message
      // Keys wait for a paste before them.
      typing = typing.then(async () => {
        if (closed) {return}
        if (kind === 'input') {type(data)}
        if (kind === 'paste') {
          run(`copy-mode -q -t ${pane.id}`)
          await pasteIntoPane(pane, data)
        }
      }).catch(error => console.error('Failed to type into an agent', error))
    },
    detach () {
      close()
      return false
    },
  }
}
