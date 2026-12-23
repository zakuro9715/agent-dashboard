import { setTimeout as sleep } from 'node:timers/promises'
import { hostedTerminal } from './agentHost.ts'
import { SendError } from './agents/common.ts'
import { paneToSendTo } from './tmux.ts'

const ECHO_TIMEOUT = 3000
const ECHO_INTERVAL = 100
const MARKER_LENGTH = 20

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
    const terminal = hostedTerminal(pid) ?? await paneToSendTo(pid)
    const before = countEcho(await terminal.capture(), text)
    await terminal.paste(text)

    const deadline = Date.now() + ECHO_TIMEOUT
    do {
      await sleep(ECHO_INTERVAL)
      if (countEcho(await terminal.capture(), text) > before) {
        await terminal.write('\r')
        return
      }
    } while (Date.now() < deadline)
    throw new SendError('not-accepted')
  } finally {
    sending.delete(pid)
  }
}
