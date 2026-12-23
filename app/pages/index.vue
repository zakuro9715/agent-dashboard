<template>
  <div>
    <v-navigation-drawer v-model="listOpen" location="left">
      <AgentList
        :agents="data?.agents ?? null"
        :failed="!!error"
        :failed-kinds="data?.errors ?? []"
        :open-keys="openKeys"
        :selected-key="selectedKey"
        @select="select"
      />
    </v-navigation-drawer>

    <div v-if="visibleKeys.length > 0" class="panes" :class="{ 'two-columns': columns === 2 }" :style="{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }">
      <SessionView
        v-for="key in visibleKeys"
        :key="key"
        :active="visibleKeys.length > 1 && key === selectedKey"
        :closable="visibleKeys.length > 1"
        :session-key="key"
        :splittable="!mobile"
        :wide="columns === 1 && !mobile"
        @close="close(key)"
        @focusin="select(key)"
        @open="select($event, true)"
        @pointerdown="select(key)"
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
  const { mobile, width } = useDisplay()

  onMounted(() => {
    listOpen.value = !mobile.value
  })

  const { data, error } = useAgents()

  const { panes, selectedKey, openKeys, select, close } = usePanes()

  // Narrow screens have room for one session. The other panes come back on a wider one.
  const visibleKeys = computed(() => mobile.value ? panes.value.keys.slice(panes.value.active).slice(0, 1) : panes.value.keys)
  const columns = computed(() => paneColumns(visibleKeys.value.length, width.value))

  // Fix the first agent in the URL so that reordering the list does not change the selection.
  watch(data, value => {
    const first = value?.agents[0]
    if (!selectedKey.value && first) select(agentKey(first))
  }, { immediate: true })

  const { t } = useI18n({ useScope: 'local' })
</script>

<style scoped>
/* Fills the space between the bars. The gaps show the background as lines between the panes. */
.panes {
  background: rgba(var(--v-border-color), var(--v-border-opacity));
  display: grid;
  gap: 1px;
  grid-auto-rows: minmax(0, 1fr);
  height: calc(100dvh - var(--v-layout-top, 0px) - var(--v-layout-bottom, 0px));
}

/* The last of three panes takes the whole second row. */
.two-columns > :nth-child(3):last-child {
  grid-column: 1 / -1;
}
</style>

<i18n lang="yaml">
ja:
  selectAgent: エージェントを選択してください
  noAgents: 起動中のエージェントはありません
en:
  selectAgent: Select an agent
  noAgents: No agents are running
</i18n>
