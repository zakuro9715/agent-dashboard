<template>
  <v-footer app>
    <v-tabs
      :aria-label="t('runningAgents')"
      density="compact"
      :model-value="selectedKey"
      show-arrows
    >
      <v-tab
        v-for="agent in sortByDirectory(agents)"
        :key="agentKey(agent)"
        :title="`${agent.title}\n${agent.cwd}`"
        :value="agentKey(agent)"
        @click="emit('select', agentKey(agent))"
      >
        <v-icon :icon="AGENT_KINDS[agent.kind].icon" start />
        <span class="title">{{ agent.title }}</span>

        <template #append>
          <AgentStatusChip size="x-small" :status="agent.status" />
        </template>
      </v-tab>
    </v-tabs>
  </v-footer>
</template>

<script setup lang="ts">
  defineProps<{
    agents: AgentSummary[]
    selectedKey: string | null
  }>()
  const emit = defineEmits<{ select: [key: string] }>()

  const { t } = useI18n({ useScope: 'local' })
</script>

<style scoped>
/* Vuetify's one-sided borders need its utility classes, which are disabled. */
.v-footer {
  border-top: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
  padding: 0;
}

.v-tabs {
  min-width: 0; /* lets the tabs scroll instead of widening the footer */
  width: 100%;
}

.title {
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>

<i18n lang="yaml">
ja:
  runningAgents: 起動中のエージェント
en:
  runningAgents: Running agents
</i18n>
