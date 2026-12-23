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

    <div class="flex-1-1-0 overflow-hidden pa-2">
      <div ref="container" class="fill-height" />
    </div>
  </v-sheet>
</template>

<script setup lang="ts">
  const props = defineProps<{ sessionKey: string, visible: boolean }>()

  const container = useTemplateRef('container')
  let resizeObserver: ResizeObserver | undefined
  /** The terminal answers queries in old output again, which would show up as typed text. */
  let replaying = false

  const { state, connect, send } = useTerminalSocket(
    () => `/api/terminal?agent=${encodeURIComponent(props.sessionKey)}`,
    ({ type, data }) => {
      if (type === 'replay') {
        replaying = true
        terminal()?.write(data, () => {
          replaying = false
        })
        sendSize()
      } else {
        terminal()?.write(data, () => send({ type: 'ack', length: data.length }))
      }
    },
  )

  function sendSize () {
    const screen = terminal()
    if (screen) send({ type: 'resize', cols: screen.cols, rows: screen.rows })
  }

  function fit () {
    const size = fittingSize()
    if (size) terminal()?.resize(size.cols, size.rows)
  }

  function open () {
    terminal()?.reset()
    connect()
    terminal()?.focus()
  }

  const { terminal, fittingSize } = useXterm(container, { scrollback: 5000 }, () => {
    terminal()?.onData(data => {
      if (!replaying) send({ type: 'input', data })
    })
    terminal()?.onResize(sendSize)
    fit()
    resizeObserver = new ResizeObserver(fit)
    resizeObserver.observe(container.value!)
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
  exited: シェルが終了しました
  not-running: このエージェントは終了しているため、ターミナルを開けません
  no-terminal: ターミナルを開けませんでした
  failed: ターミナルを開けませんでした
  disconnected: サーバーとの接続が切れました
  reopen: 開き直す
en:
  exited: The shell has exited
  not-running: Cannot open a terminal, because this agent has ended
  no-terminal: Could not open a terminal
  failed: Could not open a terminal
  disconnected: The connection to the server was lost
  reopen: Reopen
</i18n>
