import type { TerminalServerMessage } from '../../shared/types/terminal.ts'
import type { TerminalView } from '../utils/terminal.ts'
import { findAgent, findAgentScreen } from '../utils/agents/index.ts'
import { viewAgentScreen } from '../utils/agentScreen.ts'
import { isLocalRequest } from '../utils/localRequest.ts'
import { closeShell, viewShell } from '../utils/terminal.ts'

const views = new Map<string, { agent: string, view: TerminalView }>()

function parseKey (key: string): [kind: string, id: string] {
  const separator = key.indexOf(':')
  return [key.slice(0, separator), key.slice(separator + 1)]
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
      const query = new URL(peer.request.url, 'http://localhost').searchParams
      const agent = query.get('agent') ?? ''
      const running = await findAgent(...parseKey(agent))
      if (!running) {
        send({ type: 'not-running' })
        return
      }
      const ofAgent = query.get('view') === 'agent'
      const screen = ofAgent ? await findAgentScreen(running) : null
      if (ofAgent && !screen) {
        send({ type: 'no-terminal' })
        return
      }
      // The page may have been left in the meantime.
      if (peer.websocket.readyState !== 1) {return}
      let view: TerminalView
      if (!screen) {
        view = viewShell(agent, running.cwd, send)
      } else if ('terminal' in screen) {
        view = screen.terminal.attach(send)
      } else {
        view = viewAgentScreen(screen.pid, screen.pane, send)
      }
      views.set(peer.id, { agent, view })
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
    if (closed?.view.detach() && !await findAgent(...parseKey(closed.agent))) {closeShell(closed.agent)}
  },
})
