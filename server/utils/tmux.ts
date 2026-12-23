import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile, readlink } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { SendError } from './agents/common.ts'
import { isForeground } from './proc.ts'

const ECHO_TIMEOUT = 3000
const ECHO_INTERVAL = 100
const MARKER_LENGTH = 20

export interface Pane {
  socket: string
  id: string
  session: string
  title: string
  inMode: boolean
}

function tmux (socket: string, args: string[], input?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile('tmux', ['-S', socket, ...args], { timeout: 5000 }, (error, stdout) => {
      if (error) {
        reject(error)
      } else {
        resolve(stdout)
      }
    })
    // tmux may exit before reading the input, which the callback already reports.
    child.stdin?.on('error', () => {})
    child.stdin?.end(input ?? '')
  })
}

/** Finds the pane whose terminal the process reads from. */
export async function paneOf (pid: number): Promise<Pane | null> {
  try {
    const environ = await readFile(`/proc/${pid}/environ`, 'utf8')
    const socket = environ.split('\0').find(entry => entry.startsWith('TMUX='))?.slice('TMUX='.length).split(',', 1)[0]
    const tty = await readlink(`/proc/${pid}/fd/0`)
    if (!socket) {return null}
    const panes = await tmux(socket, ['list-panes', '-a', '-F', '#{pane_tty} #{pane_id} #{session_id} #{pane_in_mode} #{pane_title}'])
    for (const line of panes.split('\n')) {
      const [paneTty, id, session, mode, ...title] = line.split(' ')
      if (paneTty === tty && id && session) {return { socket, id, session, title: title.join(' '), inMode: mode !== '0' }}
    }
  } catch {
    // The process or tmux has ended.
  }
  return null
}

async function findPane (pid: number): Promise<Pane> {
  const pane = await paneOf(pid)
  if (!pane) {throw new SendError('no-terminal')}
  // In copy mode, keys would go to tmux instead of the agent.
  if (pane.inMode || !await isForeground(pid)) {throw new SendError('terminal-busy')}
  return pane
}

/** Pastes like a terminal does, so it is up to the program what to do with the text. */
export async function pasteIntoPane ({ socket, id }: Pick<Pane, 'socket' | 'id'>, text: string): Promise<void> {
  // Escape sequences could end the paste early and act as keys.
  // eslint-disable-next-line no-control-regex
  const safe = text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, '')
  const buffer = `agents-dashboard-${randomUUID()}`
  await tmux(socket, ['load-buffer', '-b', buffer, '-'], safe)
  await tmux(socket, ['paste-buffer', '-p', '-r', '-d', '-b', buffer, '-t', id])
}

const compact = (text: string) => text.replace(/[\s│┃|]/g, '')

/** Counts how often the end of the text, or a placeholder for long pastes, is on the screen. */
export function countEcho (screen: string, text: string): number {
  const marker = compact(text).slice(-MARKER_LENGTH)
  const copies = marker ? compact(screen).split(marker).length - 1 : 0
  return copies + (screen.match(/\[Pasted /gi)?.length ?? 0)
}

const sending = new Set<number>()

/**
 * Pastes the text into the terminal of an agent, then submits it. Dialogs ignore pastes, and Enter would
 * accept their selected option, so Enter is only sent once the text shows up on the screen.
 */
export async function sendToTerminal (pid: number, text: string): Promise<void> {
  if (sending.has(pid)) {throw new SendError('terminal-busy')}
  sending.add(pid)
  try {
    const pane = await findPane(pid)
    const { socket, id } = pane
    const capture = () => tmux(socket, ['capture-pane', '-p', '-t', id])
    const before = countEcho(await capture(), text)

    await pasteIntoPane(pane, text)

    const deadline = Date.now() + ECHO_TIMEOUT
    do {
      await sleep(ECHO_INTERVAL)
      if (countEcho(await capture(), text) > before) {
        await tmux(socket, ['send-keys', '-t', id, 'Enter'])
        return
      }
    } while (Date.now() < deadline)
    throw new SendError('not-accepted')
  } finally {
    sending.delete(pid)
  }
}
