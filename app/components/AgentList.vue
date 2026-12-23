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
      :class="{ open: openKeys.includes(agentKey(agent)) }"
      :title="agent.title"
      @click="emit('select', agentKey(agent), $event.ctrlKey || $event.metaKey)"
    >
      <v-list-item-subtitle class="path" :title="agent.cwd">
        <bdi dir="ltr">{{ agent.cwd }}</bdi>
      </v-list-item-subtitle>

      <v-list-item-subtitle class="agent">
        <v-icon :icon="AGENT_KINDS[agent.kind].icon" size="13" />

        <span>{{ AGENT_KINDS[agent.kind].label }}</span>
        <AgentStatusChip class="status" size="x-small" :status="agent.status" />

        <time v-if="agent.updatedAt" :title="new Date(agent.updatedAt).toLocaleString(locale)">
          {{ formatTime(agent.updatedAt) }}
        </time>
      </v-list-item-subtitle>
    </v-list-item>
  </v-list>
</template>

<script setup lang="ts">
  const props = defineProps<{
    agents: AgentSummary[] | null
    failed: boolean
    failedKinds: AgentKind[]
    /** Agents that are shown when there are several panes */
    openKeys: string[]
    selectedKey: string | null
  }>()
  const emit = defineEmits<{ select: [key: string, newPane: boolean] }>()

  const { t, locale } = useI18n({ useScope: 'local' })

  const sortedAgents = computed(() => sortByDirectory(props.agents ?? []))

  function formatTime (time: number) {
    const date = new Date(time)
    const isToday = date.toDateString() === new Date().toDateString()
    return date.toLocaleString(locale.value, isToday
      ? { hour: '2-digit', minute: '2-digit' }
      : { month: 'numeric', day: 'numeric' })
  }
</script>

<style scoped>
.open {
  box-shadow: inset 3px 0 rgb(var(--v-theme-primary));
}

/* One line that keeps the end of the path: right-to-left overflow puts the ellipsis at the start. */
.path {
  direction: rtl;
  display: block;
  text-align: left;
  white-space: nowrap;
}

.agent {
  align-items: center;
  display: flex;
  gap: 6px;
  opacity: 1;
  overflow: visible; /* the chip is taller than the line */
  white-space: nowrap;
}

/* Dims everything but the status, which a subtitle would dim as well. */
.agent > :not(.v-chip) {
  opacity: var(--v-medium-emphasis-opacity);
}

/* Pushes the status and the time to the right edge. */
.status {
  margin-inline-start: auto;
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
