<template>
  <v-list-item :active="active" :class="{ open }" :title="agent.title">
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
