<template>
  <v-sheet class="d-flex flex-column overflow-hidden" color="surface">
    <v-alert
      v-if="state !== 'open'"
      class="flex-0-0"
      density="compact"
      :text="t(state)"
      tile
      :type="state === 'exited' || state === 'no-terminal' ? 'info' : 'error'"
      variant="tonal"
    >
      <template v-if="state !== 'not-running'" #append>
        <v-btn
          v-if="state === 'no-terminal'"
          size="small"
          :text="t('move')"
          variant="text"
          @click="emit('move')"
        />

        <v-btn
          v-else
          size="small"
          :text="t('reopen')"
          variant="text"
          @click="open"
        />
      </template>
    </v-alert>

    <div ref="scroller" class="flex-1-1-0 overflow-auto ma-2" @wheel.capture="scrollFirst">
      <div ref="container" class="fill-height" @paste.capture.prevent.stop="paste" />
    </div>
  </v-sheet>
</template>

<script setup lang="ts">
  const props = defineProps<{ sessionKey: string, visible: boolean }>()
  /** Asks to open the agent in a terminal of the dashboard */
  const emit = defineEmits<{ move: [] }>()

  const container = useTemplateRef('container')
  const scroller = useTemplateRef('scroller')
  let resizeObserver: ResizeObserver | undefined

  const { state, connect, send } = useTerminalSocket(
    () => `/api/terminal?view=agent&agent=${encodeURIComponent(props.sessionKey)}`,
    message => {
      if (message.type === 'output') {
        terminal()?.write(message.data, () => send({ type: 'ack', length: message.data.length }))
        return
      }
      // Output is processed later, so the size has to wait for what came before.
      terminal()?.write('\u001Bc', () => {
        ownSize = message.type === 'replay'
        terminal()?.resize(message.cols, message.rows)
      })
      terminal()?.write(message.data, fit)
    },
  )

  /** Whether the agent runs in a terminal of the dashboard, which has the size of this pane */
  let ownSize = false

  function fit () {
    if (ownSize) {
      const size = fittingSize()
      if (!size) return
      terminal()?.resize(size.cols, size.rows)
      send({ type: 'resize', cols: size.cols, rows: size.rows })
      return
    }
    // The size belongs to another terminal, so it may not fit. Agents have their input at the bottom.
    if (!scroller.value) return
    // The scrollable height can still be that of a larger screen.
    const height = container.value?.querySelector('.xterm-screen')?.clientHeight ?? 0
    scroller.value.scrollTop = height - scroller.value.clientHeight
  }

  /** Moves the visible part to its edge before the agent gets the wheel. */
  function scrollFirst (event: WheelEvent) {
    const { scrollTop, scrollHeight, clientHeight, scrollLeft, scrollWidth, clientWidth } = scroller.value!
    const canMove = (delta: number, position: number, end: number) => delta < 0 ? position > 0 : delta > 0 && position < end - 1
    const sideways = event.shiftKey && !event.deltaX
    const x = sideways ? event.deltaY : event.deltaX
    const y = sideways ? 0 : event.deltaY
    if (canMove(y, scrollTop, scrollHeight - clientHeight) || canMove(x, scrollLeft, scrollWidth - clientWidth)) event.stopPropagation()
  }

  function open () {
    connect()
    terminal()?.focus()
  }

  /** Only the server knows whether the agent wants pasted text to be marked. */
  function paste (event: ClipboardEvent) {
    const data = event.clipboardData?.getData('text/plain')
    if (data) send({ type: 'paste', data })
  }

  const { terminal, fittingSize } = useXterm(container, { scrollback: 5000 }, () => {
    const screen = terminal()!
    screen.onData(data => {
      // The agent should not take this page for its other terminal losing the focus.
      if (ownSize || (data !== '\u001B[I' && data !== '\u001B[O')) send({ type: 'input', data })
    })
    resizeObserver = new ResizeObserver(fit)
    resizeObserver.observe(scroller.value!)
    open()
  })
  onBeforeUnmount(() => resizeObserver?.disconnect())

  watch(() => props.visible, async visible => {
    if (!visible) return
    // The parent shows this component after its props have changed, and hidden elements take no focus.
    await nextTick()
    terminal()?.focus()
  })

  const { t } = useI18n({ useScope: 'local' })
</script>

<i18n lang="yaml">
ja:
  exited: エージェントの画面が閉じました
  not-running: このエージェントは終了しています
  no-terminal: 別の端末で動いているため、画面を表示できません
  move: ここで開く
  failed: 画面を開けませんでした
  disconnected: サーバーとの接続が切れました
  reopen: 開き直す
en:
  exited: The agent's screen was closed
  not-running: This agent has ended
  no-terminal: Cannot show the screen, because the agent runs in another terminal
  move: Open here
  failed: Could not open the screen
  disconnected: The connection to the server was lost
  reopen: Reopen
</i18n>
