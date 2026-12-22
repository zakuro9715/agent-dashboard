<template>
  <v-chip
    :color="STATUS_STYLES[status].color"
    :prepend-icon="STATUS_STYLES[status].icon"
    size="small"
    :text="count !== undefined && xs ? String(count) : label"
    :title="label"
    variant="tonal"
  />
</template>

<script setup lang="ts">
  const props = defineProps<{
    status: AgentStatus
    /** Shown after the status, or in place of it on narrow screens */
    count?: number
  }>()

  const { xs } = useDisplay()

  const { t } = useI18n({ useScope: 'local' })
  const label = computed(() =>
    props.count === undefined ? t(props.status) : `${t(props.status)} ${props.count}`)
</script>

<i18n lang="yaml">
ja:
  busy: 処理中
  waiting: 確認待ち
  idle: 入力待ち
  unknown: 不明
en:
  busy: Working
  waiting: Needs answer
  idle: Waiting for input
  unknown: Unknown
</i18n>
