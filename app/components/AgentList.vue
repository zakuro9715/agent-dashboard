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
      :title="agent.title"
      @click="emit('select', agentKey(agent))"
    >
      <v-list-item-subtitle class="path" :title="agent.cwd">
        <bdi dir="ltr">{{ agent.cwd }}</bdi>
      </v-list-item-subtitle>

      <v-list-item-subtitle class="agent">
        <v-icon
          class="agent-icon"
          :icon="AGENT_KINDS[agent.kind].icon"
          :style="{ fontSize: `${AGENT_KINDS[agent.kind].iconSize}px` }"
        />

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
      : { month: 'numeric', day: 'numeric' })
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

/* The box matches the drawn shape, so it lines up with the text above. */
.agent-icon {
  height: 12px;
  min-width: 0;
  width: 12px;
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
