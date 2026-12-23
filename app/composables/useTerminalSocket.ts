export type TerminalState = 'open' | 'exited' | 'not-running' | 'no-terminal' | 'failed' | 'disconnected'

type ContentMessage = Extract<TerminalServerMessage, { data: string }>

/** Connects to a terminal on the server until the component is gone. */
export function useTerminalSocket (path: () => string, receive: (message: ContentMessage) => void) {
  const state = ref<TerminalState>('open')
  let socket: WebSocket | undefined

  function connect () {
    state.value = 'open'
    const current = new WebSocket(`${location.origin.replace(/^http/, 'ws')}${path()}`)
    socket?.close()
    socket = current
    current.addEventListener('message', event => {
      if (socket !== current) {return}
      const message: TerminalServerMessage = JSON.parse(event.data)
      if ('data' in message) {
        receive(message)
      } else {
        state.value = message.type === 'exit' ? 'exited' : message.type
      }
    })
    current.addEventListener('close', () => {
      if (socket === current && state.value === 'open') {state.value = 'disconnected'}
    })
  }

  function send (message: TerminalClientMessage) {
    if (socket?.readyState === WebSocket.OPEN) {socket.send(JSON.stringify(message))}
  }

  onBeforeUnmount(() => {
    const current = socket
    socket = undefined
    current?.close()
  })

  return { state, connect, send }
}
