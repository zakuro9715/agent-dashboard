<template>
  <div :aria-label="t('summary')" class="summary" role="group">
    <AgentStatusChip v-for="{ status, count } in counts" :key="status" :count="count" :status="status" />
  </div>
</template>

<script setup lang="ts">
  const props = defineProps<{ agents: AgentSummary[] }>()

  const STATUSES: AgentStatus[] = ['busy', 'waiting', 'idle', 'unknown']

  const counts = computed(() => STATUSES
    .map(status => ({ status, count: props.agents.filter(agent => agent.status === status).length }))
    .filter(({ count }) => count > 0))

  const { t } = useI18n({ useScope: 'local' })
</script>

<style scoped>
.summary {
  display: flex;
  gap: 6px;
}
</style>

<i18n lang="yaml">
ja:
  summary: 状態ごとのエージェント数
en:
  summary: Number of agents by status
</i18n>
