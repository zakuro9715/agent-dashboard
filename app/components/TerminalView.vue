<template>
  <v-sheet class="d-flex flex-column overflow-hidden" color="surface">
    <v-alert
      v-if="state !== 'open'"
      class="flex-0-0"
      density="compact"
      :text="t(state)"
      tile
      :type="state === 'exited' ? 'info' : 'error'"
      variant="tonal"
    >
      <template v-if="state !== 'not-running'" #append>
        <v-btn size="small" :text="t('reopen')" variant="text" @click="connect" />
      </template>
    </v-alert>

    <div class="flex-1-1-0 overflow-hidden pa-2">
      <div ref="container" class="fill-height" />
    </div>
  </v-sheet>
</template>

<script setup lang="ts">
  import type { FitAddon } from '@xterm/addon-fit'
  import type { Terminal } from '@xterm/xterm'
  import '@xterm/xterm/css/xterm.css'

  const props = defineProps<{ sessionKey: string, visible: boolean }>()

  const state = ref<'open' | 'exited' | 'not-running' | 'failed' | 'disconnected'>('open')
  const container = useTemplateRef('container')
  const theme = useTheme()

  let terminal: Terminal | undefined
  let fitAddon: FitAddon | undefined
  let socket: WebSocket | undefined
  let resizeObserver: ResizeObserver | undefined
  let unmounted = false
  /** The terminal answers queries in old output again, which would show up as typed text. */
  let replaying = false

  function send (message: TerminalClientMessage) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
  }

  function sendSize () {
    if (terminal) send({ type: 'resize', cols: terminal.cols, rows: terminal.rows })
  }

  function fit () {
    // A hidden terminal has no size.
    if (container.value?.clientHeight) fitAddon?.fit()
  }

  function receive (message: TerminalServerMessage) {
    switch (message.type) {
      case 'replay': {
        replaying = true
        terminal?.write(message.data, () => {
          replaying = false
        })
        sendSize()
        break
      }
      case 'output': {
        terminal?.write(message.data, () => send({ type: 'ack', length: message.data.length }))
        break
      }
      case 'exit': {
        state.value = 'exited'
        break
      }
      default: {
        state.value = message.type
      }
    }
  }

  function connect () {
    state.value = 'open'
    terminal?.reset()
    const current = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/terminal?agent=${encodeURIComponent(props.sessionKey)}`)
    socket?.close()
    socket = current
    current.addEventListener('message', event => receive(JSON.parse(event.data)))
    current.addEventListener('close', () => {
      if (socket === current && state.value === 'open') state.value = 'disconnected'
    })
    terminal?.focus()
  }

  function updateTheme () {
    const { colors, dark } = theme.current.value
    if (!terminal) return
    terminal.options.theme = {
      background: String(colors.surface),
      foreground: String(colors['on-surface']),
      cursor: String(colors['on-surface']),
      cursorAccent: String(colors.surface),
      selectionBackground: `${colors.primary}66`,
    }
    // The default colors are made for dark backgrounds.
    terminal.options.minimumContrastRatio = dark ? 1 : 4.5
  }

  onMounted(async () => {
    const [{ Terminal }, { FitAddon }] = await Promise.all([
      import('@xterm/xterm'),
      import('@xterm/addon-fit'),
      // The size of the characters is measured once.
      document.fonts.load('14px "Roboto Mono"').catch(() => {}),
    ])
    if (unmounted || !container.value) return

    terminal = new Terminal({ fontFamily: '"Roboto Mono", monospace', fontSize: 14, scrollback: 5000 })
    fitAddon = new FitAddon()
    terminal.loadAddon(fitAddon)
    updateTheme()
    terminal.open(container.value)
    terminal.onData(data => {
      if (!replaying) send({ type: 'input', data })
    })
    terminal.onResize(sendSize)
    // Copies the selection if there is one. Otherwise the shell gets Ctrl+C.
    terminal.attachCustomKeyEventHandler(event => !(event.ctrlKey && event.key === 'c' && terminal?.hasSelection()))
    fit()
    resizeObserver = new ResizeObserver(fit)
    resizeObserver.observe(container.value)
    connect()
  })

  onBeforeUnmount(() => {
    unmounted = true
    resizeObserver?.disconnect()
    const current = socket
    socket = undefined
    current?.close()
    terminal?.dispose()
  })

  watch(theme.current, updateTheme)
  watch(() => props.visible, async visible => {
    if (!visible) return
    // The parent shows this component after its props have changed, and hidden elements take no focus.
    await nextTick()
    terminal?.focus()
  })

  const { t } = useI18n({ useScope: 'local' })
</script>

<i18n lang="yaml">
ja:
  exited: シェルが終了しました
  not-running: このエージェントは終了しているため、ターミナルを開けません
  failed: ターミナルを開けませんでした
  disconnected: サーバーとの接続が切れました
  reopen: 開き直す
en:
  exited: The shell has exited
  not-running: Cannot open a terminal, because this agent has ended
  failed: Could not open a terminal
  disconnected: The connection to the server was lost
  reopen: Reopen
</i18n>
