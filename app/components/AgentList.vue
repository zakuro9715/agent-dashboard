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
    <div class="d-flex align-center">
      <v-list-subheader class="flex-1-1-0">{{ t('runningAgents') }} {{ agents?.length }}</v-list-subheader>
      <StartAgentDialog @started="emit('started', $event)" />
    </div>

    <AgentListItem
      v-for="agent in sortedAgents"
      :key="agentKey(agent)"
      :active="agentKey(agent) === selectedKey"
      :agent="agent"
      :open="openKeys.includes(agentKey(agent))"
      @click="emit('select', agentKey(agent), $event.ctrlKey || $event.metaKey)"
    />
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
  const emit = defineEmits<{ select: [key: string, newPane: boolean], started: [key: string] }>()

  const { t } = useI18n({ useScope: 'local' })

  const sortedAgents = computed(() => sortByDirectory(props.agents ?? []))
</script>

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
