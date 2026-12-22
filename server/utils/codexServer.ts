import WebSocket from 'ws'

const TIMEOUT = 10_000

/** Returns the result of one method of the Codex app server that the running sessions share. */
export function callCodexServer (socketPath: string, method: string, params?: object): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws+unix://${socketPath}:/`, { handshakeTimeout: TIMEOUT })
    const timer = setTimeout(() => finish(new Error(`${method} timed out`)), TIMEOUT)

    function finish (error: Error | null, result?: unknown) {
      clearTimeout(timer)
      socket.close()
      if (error) {
        reject(error)
      } else {
        resolve(result)
      }
    }

    const send = (message: object) => socket.send(JSON.stringify(message))

    socket.on('error', finish)
    socket.on('close', () => finish(new Error(`The connection closed before ${method} finished`)))
    socket.on('open', () => send({
      id: 1,
      method: 'initialize',
      params: { clientInfo: { name: 'agents-dashboard', title: null, version: '0' }, capabilities: null },
    }))
    socket.on('message', data => {
      const message = JSON.parse(String(data))
      // Notifications about all sessions arrive as well.
      if (message.method || (message.id !== 1 && message.id !== 2)) {return}
      if (message.error) {
        finish(new Error(message.error.message))
      } else if (message.id === 1) {
        send({ method: 'initialized' })
        send({ id: 2, method, params })
      } else {
        finish(null, message.result)
      }
    })
  })
}
