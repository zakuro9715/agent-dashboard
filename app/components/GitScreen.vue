<template>
  <v-sheet class="overflow-hidden pa-2" color="surface">
    <div ref="container" class="fill-height" @click="click" />
  </v-sheet>
</template>

<script setup lang="ts">
  const props = defineProps<{ status: GitStatus, diffs: Map<string, GitDiff | null> }>()
  const emit = defineEmits<{ action: [action: GitAction] }>()

  // Clears everything without showing the empty screen in between.
  const BEGIN = '\u001B[?2026h\u001B[?25l\u001B[3J\u001B[H\u001B[2J'
  const END = '\u001B[?2026l'

  const { t } = useI18n({ useScope: 'local' })
  const columns = ref(0)
  const lines = computed(() => gitScreen(props.status, props.diffs, columns.value, {
    detached: t('detached'),
    count: t('count', { staged: props.status.files.filter(file => file.staged).length, total: props.status.files.length }),
    selectAll: t('selectAll'),
    clear: t('clear'),
    push: [t('push'), props.status.push?.ahead && `+${props.status.push.ahead}`, props.status.push?.behind && `-${props.status.push.behind}`].filter(Boolean).join(' '),
    discard: t('discard'),
    clean: t('clean'),
    conflict: t('conflict'),
    truncated: t('truncated'),
    noDiff: t('noDiff'),
  }))
  const content = computed(() => lines.value.map(line => line.text).join('\r\n'))

  const container = useTemplateRef('container')
  let resizeObserver: ResizeObserver | undefined
  const { terminal, fittingSize } = useXterm(container, { disableStdin: true, scrollback: 500_000 }, () => {
    terminal()?.registerLinkProvider({ provideLinks: (row, callback) => callback(linksAt(row)) })
    fit()
    resizeObserver = new ResizeObserver(fit)
    resizeObserver.observe(container.value!)
  })
  onBeforeUnmount(() => resizeObserver?.disconnect())

  function fit () {
    const size = fittingSize()
    if (!size) return
    terminal()?.resize(size.cols, size.rows)
    columns.value = size.cols
  }

  function draw () {
    const screen = terminal()
    if (!screen || !columns.value) return
    const position = screen.buffer.active.viewportY
    screen.write(BEGIN + content.value + END, () => screen.scrollToLine(position))
  }
  // A poll without changes gives the same content, which keeps the selection.
  watch([content, columns], draw, { flush: 'post' })

  /** Clickable parts of a row, counted from 1. Long lines of diffs take several rows. */
  function targetsAt (row: number): GitTarget[] {
    const buffer = terminal()!.buffer.active
    if (buffer.getLine(row - 1)?.isWrapped) return []
    let index = -1
    for (let y = 0; y < row; y++) {
      if (!buffer.getLine(y)?.isWrapped) index++
    }
    return lines.value[index]?.targets ?? []
  }

  /** Links only change the pointer. They miss clicks when it comes back to the cell that it left. */
  function linksAt (row: number) {
    return targetsAt(row).map(({ start, end }) => ({
      range: { start: { x: start, y: row }, end: { x: end, y: row } },
      text: '',
      decorations: { underline: false, pointerCursor: true },
      activate: () => {},
    }))
  }

  function click (event: MouseEvent) {
    const screen = terminal()
    const area = container.value?.querySelector('.xterm-screen')?.getBoundingClientRect()
    if (!screen || !area || screen.hasSelection()) return
    const column = Math.floor((event.clientX - area.left) / area.width * screen.cols) + 1
    const row = Math.floor((event.clientY - area.top) / area.height * screen.rows) + 1
    if (row < 1 || row > screen.rows) return
    const target = targetsAt(screen.buffer.active.viewportY + row).find(({ start, end }) => start <= column && column <= end)
    if (target) emit('action', target.action)
  }
</script>

<i18n lang="yaml">
ja:
  detached: （ブランチなし）
  count: ステージ済み {staged} / {total}
  selectAll: 全選択
  clear: クリア
  push: プッシュ
  discard: 破棄
  clean: 変更はありません
  conflict: 競合
  truncated: 長いため以降を省略しています
  noDiff: 表示できる差分はありません
en:
  detached: (no branch)
  count: '{staged} / {total} staged'
  selectAll: Select all
  clear: Clear
  push: Push
  discard: Discard
  clean: No changes
  conflict: conflict
  truncated: The rest is not shown because it is too long
  noDiff: No differences to show
</i18n>
