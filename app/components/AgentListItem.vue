<template>
  <v-list-item :active="active || open" :color="active ? 'primary' : undefined" :title="agent.title">
    <AgentPath :path="agent.cwd" />

    <v-list-item-subtitle class="d-flex align-center ga-2 opacity-100 overflow-visible text-no-wrap">
      <v-icon class="text-medium-emphasis" :icon="AGENT_KINDS[agent.kind].icon" size="13" />
      <span class="text-medium-emphasis">{{ AGENT_KINDS[agent.kind].label }}</span>
      <AgentStatusChip class="ms-auto" size="x-small" :status="agent.status" />

      <time v-if="agent.updatedAt" class="text-medium-emphasis" :title="new Date(agent.updatedAt).toLocaleString(locale)">
        {{ formatTime(agent.updatedAt) }}
      </time>
    </v-list-item-subtitle>
  </v-list-item>
</template>

<script setup lang="ts">
  defineProps<{
    agent: AgentSummary
    active: boolean
    /** Marks agents that are shown when there are several panes */
    open: boolean
  }>()

  const { locale } = useI18n()

  function formatTime (time: number) {
    const date = new Date(time)
    const isToday = date.toDateString() === new Date().toDateString()
    return date.toLocaleString(locale.value, isToday
      ? { hour: '2-digit', minute: '2-digit' }
      : { month: 'numeric', day: 'numeric' })
  }
</script>
