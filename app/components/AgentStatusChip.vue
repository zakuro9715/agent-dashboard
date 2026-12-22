<template>
  <v-chip
    :color="STATUS_STYLES[status].color"
    :prepend-icon="STATUS_STYLES[status].icon"
    size="small"
    :text="t(status)"
    variant="tonal"
  />
</template>

<script setup lang="ts">
  defineProps<{ status: AgentStatus }>()

  const { t } = useI18n({ useScope: 'local' })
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
