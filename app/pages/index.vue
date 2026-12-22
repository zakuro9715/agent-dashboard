<template>
  <div>
    <v-navigation-drawer v-model="listOpen" location="right" width="360">
      <AgentList
        :agents="data?.agents ?? null"
        :failed="!!error"
        :failed-kinds="data?.errors ?? []"
        :selected-key="selectedKey"
        @select="select"
      />
    </v-navigation-drawer>

    <SessionView v-if="selectedKey" :key="selectedKey" :agent-key="selectedKey" />

    <v-empty-state
      v-else-if="data"
      icon="mdi-robot-outline"
      :title="data.agents.length > 0 ? t('selectAgent') : t('noAgents')"
    />
  </div>
</template>

<script setup lang="ts">
  const route = useRoute()
  const router = useRouter()
  const listOpen = useAgentListOpen()
  const { mobile } = useDisplay()

  onMounted(() => {
    listOpen.value = !mobile.value
  })

  const { data, error } = usePolling(() => $fetch<AgentListResponse>('/api/agents'))

  const selectedKey = computed(() => {
    const value = route.query.agent
    return typeof value === 'string' && value.includes(':') ? value : null
  })

  function select (key: string) {
    router.replace({ query: { ...route.query, agent: key } })
  }

  // Fix the first agent in the URL so that reordering the list does not change the selection.
  watch(data, value => {
    const first = value?.agents[0]
    if (!selectedKey.value && first) select(agentKey(first))
  })

  const { t } = useI18n({ useScope: 'local' })
</script>

<i18n lang="yaml">
ja:
  selectAgent: エージェントを選択してください
  noAgents: 起動中のエージェントはありません
en:
  selectAgent: Select an agent
  noAgents: No agents are running
</i18n>
