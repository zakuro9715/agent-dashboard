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
        <v-btn size="small" :text="t('reopen')" variant="text" @click="open" />
      </template>
    </v-alert>

    <div ref="scroller" class="flex-1-1-0 overflow-auto ma-2" @wheel.capture="scrollFirst">
      <div ref="container" class="fill-height" @paste.capture.prevent.stop="paste" />
    </div>
  </v-sheet>
</template>

<script setup lang="ts">
  const props = defineProps<{ sessionKey: string, visible: boolean }>()

  const container = useTemplateRef('container')
  const scroller = useTemplateRef('scroller')
  let resizeObserver: ResizeObserver | undefined

  const { state, connect, send } = useTerminalSocket(
    () => `/api/terminal?view=agent&agent=${encodeURIComponent(props.sessionKey)}`,
    message => {
      if (message.type === 'screen') {
        // Output is processed later, so the size has to wait for what came before.
        terminal()?.write('\u001Bc', () => {
          terminal()?.resize(message.cols, message.rows)
          showInput()
        })
      }
      terminal()?.write(message.data)
    },
  )

  /** The size belongs to the agent's own terminal, so it may not fit. Agents have their input at the bottom. */
  function showInput () {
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

  /** Only tmux knows whether the agent wants pasted text to be marked. */
  function paste (event: ClipboardEvent) {
    const data = event.clipboardData?.getData('text/plain')
    if (data) send({ type: 'paste', data })
  }

  const { terminal } = useXterm(container, { scrollback: 5000 }, () => {
    const screen = terminal()!
    // The agent's own terminal answers these queries already. A second answer would show up as typed text.
    const ignore = () => true
    for (const id of [
      { final: 'c' }, { prefix: '>', final: 'c' }, { prefix: '=', final: 'c' }, { prefix: '>', final: 'q' },
      { final: 'n' }, { prefix: '?', final: 'n' }, { final: 't' }, { prefix: '?', final: 'u' },
      { intermediates: '$', final: 'p' }, { prefix: '?', intermediates: '$', final: 'p' },
    ]) screen.parser.registerCsiHandler(id, ignore)
    screen.parser.registerDcsHandler({ intermediates: '$', final: 'q' }, ignore)
    for (const id of [4, 10, 11, 12]) screen.parser.registerOscHandler(id, ignore)

    screen.onData(data => {
      // The agent should not take this page for its own terminal losing the focus.
      if (data !== '\u001B[I' && data !== '\u001B[O') send({ type: 'input', data })
    })
    resizeObserver = new ResizeObserver(showInput)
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
  no-terminal: tmux の中にこのエージェントの画面が見つかりません
  failed: 画面を開けませんでした
  disconnected: サーバーとの接続が切れました
  reopen: 開き直す
en:
  exited: The agent's screen was closed
  not-running: This agent has ended
  no-terminal: Could not find the screen of this agent in tmux
  failed: Could not open the screen
  disconnected: The connection to the server was lost
  reopen: Reopen
</i18n>
