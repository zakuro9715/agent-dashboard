import type { TerminalServerMessage } from '../../shared/types/terminal.ts'
import type { TerminalView } from '../utils/terminal.ts'
import { findAgent } from '../utils/agents/index.ts'
import { isLocalRequest } from '../utils/localRequest.ts'
import { closeTerminal, viewTerminal } from '../utils/terminal.ts'

const views = new Map<string, { agent: string, view: TerminalView }>()

async function isRunning (key: string) {
  const separator = key.indexOf(':')
  return findAgent(key.slice(0, separator), key.slice(separator + 1))
}

export default defineWebSocketHandler({
  // Middleware does not see upgrades, and browsers let any site open a WebSocket here. The method makes this check
  // the origin, which it only does for requests that change something.
  upgrade ({ headers }) {
    if (!isLocalRequest('POST', headers.get('host') ?? undefined, headers.get('origin') ?? undefined)) {
      return new Response('Forbidden', { status: 403 })
    }
  },
  async open (peer) {
    const send = (message: TerminalServerMessage) => {
      peer.send(JSON.stringify(message))
    }
    try {
      const agent = new URL(peer.request.url, 'http://localhost').searchParams.get('agent') ?? ''
      const running = await isRunning(agent)
      if (!running) {
        send({ type: 'not-running' })
        return
      }
      // The page may have been left in the meantime.
      if (peer.websocket.readyState !== 1) {return}
      views.set(peer.id, { agent, view: viewTerminal(agent, running.cwd, send) })
    } catch (error) {
      console.error('Failed to open a terminal', error)
      send({ type: 'failed' })
    }
  },
  message (peer, message) {
    views.get(peer.id)?.view.receive(message.json())
  },
  async close (peer) {
    const closed = views.get(peer.id)
    views.delete(peer.id)
    // Without the agent, there is no way back to its terminal.
    if (closed?.view.detach() && !await isRunning(closed.agent)) {closeTerminal(closed.agent)}
  },
})
