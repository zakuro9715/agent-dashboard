<template>
  <div class="fill-height">
    <v-navigation-drawer v-model="listOpen" location="left">
      <AgentList
        :agents="data?.agents ?? null"
        :failed="!!error"
        :failed-kinds="data?.errors ?? []"
        :open-keys="openKeys"
        :selected-key="selectedKey"
        @select="select"
        @started="select($event)"
      />
    </v-navigation-drawer>

    <div v-if="visibleKeys.length > 0" class="d-flex fill-height overflow-x-auto">
      <SessionView
        v-for="key in visibleKeys"
        :key="key"
        :active="visibleKeys.length > 1 && key === selectedKey"
        class="flex-1-0-0"
        :closable="visibleKeys.length > 1"
        :min-width="visibleKeys.length > 1 ? 400 : 0"
        :session-key="key"
        :splittable="!mobile"
        :wide="visibleKeys.length === 1 && !mobile"
        @close="close(key)"
        @focusin="select(key)"
        @open="select($event, true)"
        @pointerdown="select(key)"
        @rename="rename(key, $event)"
      />
    </div>

    <v-empty-state
      v-else-if="data"
      icon="mdi-robot-outline"
      :title="data.agents.length > 0 ? t('selectAgent') : t('noAgents')"
    />
  </div>
</template>

<script setup lang="ts">
  const listOpen = useAgentListOpen()
  const { mobile } = useDisplay()

  onMounted(() => {
    listOpen.value = !mobile.value
  })

  const { data, error } = useAgents()

  const { panes, selectedKey, openKeys, select, close, rename } = usePanes()

  // Narrow screens have room for one session. The other panes come back on a wider one.
  const visibleKeys = computed(() => mobile.value ? panes.value.keys.slice(panes.value.active).slice(0, 1) : panes.value.keys)

  // Fix the first agent in the URL so that reordering the list does not change the selection.
  watch(data, value => {
    const first = value?.agents[0]
    if (!selectedKey.value && first) select(agentKey(first))
  }, { immediate: true })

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
