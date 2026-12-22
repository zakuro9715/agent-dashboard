<template>
  <v-progress-linear v-if="!agents && !failed" indeterminate />

  <v-alert
    v-if="failed"
    density="compact"
    :text="t('listError')"
    tile
    type="error"
    variant="tonal"
  />

  <v-alert
    v-if="failedKinds.length > 0"
    density="compact"
    :text="t('kindError', { kinds: failedKinds.map(kind => AGENT_KINDS[kind].label).join(', ') })"
    tile
    type="warning"
    variant="tonal"
  />

  <v-list :aria-label="t('runningAgents')" lines="two" nav>
    <v-list-subheader>{{ t('runningAgents') }} {{ agents?.length }}</v-list-subheader>

    <v-list-item
      v-for="agent in sortedAgents"
      :key="agentKey(agent)"
      :active="agentKey(agent) === selectedKey"
      :prepend-icon="AGENT_KINDS[agent.kind].icon"
      :title="agent.title"
      @click="emit('select', agentKey(agent))"
    >
      <v-list-item-subtitle class="path" :title="agent.cwd">
        <bdi dir="ltr">{{ agent.cwd }}</bdi>
      </v-list-item-subtitle>

      <v-list-item-subtitle>
        {{ AGENT_KINDS[agent.kind].label }}
        <template v-if="agent.updatedAt"> · {{ formatTime(agent.updatedAt) }}</template>
      </v-list-item-subtitle>

      <template #append>
        <AgentStatusChip size="x-small" :status="agent.status" />
      </template>
    </v-list-item>
  </v-list>
</template>

<script setup lang="ts">
  const props = defineProps<{
    agents: AgentSummary[] | null
    failed: boolean
    failedKinds: AgentKind[]
    selectedKey: string | null
  }>()
  const emit = defineEmits<{ select: [key: string] }>()

  const { t, locale } = useI18n({ useScope: 'local' })

  // The sort is stable, so agents in the same directory keep the API order (status, then newest).
  const sortedAgents = computed(() =>
    (props.agents ?? []).toSorted((a, b) => a.cwd.localeCompare(b.cwd)))

  function formatTime (time: number) {
    const date = new Date(time)
    const isToday = date.toDateString() === new Date().toDateString()
    return date.toLocaleString(locale.value, isToday
      ? { hour: '2-digit', minute: '2-digit' }
      : { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  }
</script>

<style scoped>
/* One line that keeps the end of the path: right-to-left overflow puts the ellipsis at the start. */
.path {
  direction: rtl;
  display: block;
  text-align: left;
  white-space: nowrap;
}
</style>

<i18n lang="yaml">
ja:
  runningAgents: 起動中のエージェント
  listError: 一覧を取得できませんでした。再試行しています。
  kindError: '状態を読み取れませんでした: {kinds}'
en:
  runningAgents: Running agents
  listError: Could not load the list. Retrying.
  kindError: 'Could not read the state of: {kinds}'
</i18n>
