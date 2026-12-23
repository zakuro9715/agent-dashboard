<template>
  <v-footer app>
    <v-slide-group ref="group" :aria-label="t('runningAgents')" role="navigation" show-arrows>
      <!-- The slide group handles focus and keys for direct children only, so the browser's behavior is kept here. -->
      <section
        v-for="{ repository, agents: members } in groups"
        :key="repository"
        class="group"
        @focusin.stop
        @keydown.stop
      >
        <button
          :aria-pressed="isShowing(openKeys, members.map(agentKey))"
          class="repository"
          :disabled="mobile"
          :title="mobile ? repository : `${repository}\n${t('toggleAll')}`"
          type="button"
          @click="emit('toggle-all', members.map(agentKey))"
        >
          {{ repository.split('/').pop() || t('noRepository') }}
          <v-icon v-if="!mobile && members.length > 1" icon="mdi-view-split-vertical" size="12" />
        </button>

        <v-list v-if="expanded" class="sessions details" lines="two" nav>
          <AgentListItem
            v-for="agent in members"
            :key="agentKey(agent)"
            :active="agentKey(agent) === selectedKey"
            :agent="agent"
            :aria-current="agentKey(agent) === selectedKey"
            :open="openKeys.includes(agentKey(agent))"
            @click="emit('select', agentKey(agent), $event.ctrlKey || $event.metaKey)"
          />
        </v-list>

        <div v-else class="sessions">
          <v-btn
            v-for="agent in members"
            :key="agentKey(agent)"
            :active="agentKey(agent) === selectedKey"
            :aria-current="agentKey(agent) === selectedKey"
            :class="{ open: openKeys.includes(agentKey(agent)) }"
            size="small"
            :title="`${agent.title}\n${agent.cwd}`"
            variant="text"
            @click="emit('select', agentKey(agent), $event.ctrlKey || $event.metaKey)"
          >
            <v-icon :icon="AGENT_KINDS[agent.kind].icon" start />
            <span class="title">{{ agent.title }}</span>

            <template #append>
              <AgentStatusChip icon-only :status="agent.status" />
            </template>
          </v-btn>
        </div>
      </section>
    </v-slide-group>

    <v-btn
      :aria-expanded="expanded"
      :aria-label="t('details')"
      :icon="expanded ? 'mdi-chevron-down' : 'mdi-chevron-up'"
      size="small"
      :title="t('details')"
      variant="text"
      @click="expanded = !expanded"
    />
  </v-footer>
</template>

<script setup lang="ts">
  const props = defineProps<{
    agents: ListedAgent[]
    /** Agents that are shown when there are several panes */
    openKeys: string[]
    selectedKey: string | null
  }>()
  const emit = defineEmits<{ select: [key: string, newPane: boolean], 'toggle-all': [keys: string[]] }>()

  // Narrow screens show one session at a time.
  const { mobile } = useDisplay()

  const groups = computed(() =>
    [...Map.groupBy(sortByDirectory(props.agents), agent => agent.repository)]
      .map(([repository, agents]) => ({ repository, agents }))
      .toSorted((a, b) => a.repository.localeCompare(b.repository)))

  // A cookie, so that the server already renders the right height.
  const expanded = useCookie<boolean>('agentBarExpanded', { default: () => false, maxAge: 365 * 24 * 60 * 60, sameSite: 'strict' })

  const group = useTemplateRef('group')

  function showSelected () {
    group.value?.$el.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  onMounted(showSelected)
  watch([() => props.selectedKey, expanded], showSelected, { flush: 'post' })

  const { t } = useI18n({ useScope: 'local' })
</script>

<style scoped>
/* Vuetify's one-sided borders need its utility classes, which are disabled. */
.v-footer {
  border-top: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
  padding: 4px 0;
}

.v-slide-group {
  min-width: 0; /* lets the list scroll instead of widening the footer */
  flex: 1;
}

.group {
  padding-inline: 4px;
}

.group + .group {
  border-inline-start: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
}

/* Stays in view while the sessions of a wide group are scrolled. */
.repository {
  font-size: 0.75rem;
  inset-inline-start: 0;
  border-radius: 4px;
  opacity: var(--v-medium-emphasis-opacity);
  padding-inline: 8px;
  position: sticky;
  white-space: nowrap;
  width: fit-content;
}

.repository:not(:disabled) {
  cursor: pointer;
}

.repository:not(:disabled):is(:hover, :focus-visible) {
  background: rgba(var(--v-theme-on-surface), 0.12);
  opacity: 1;
}

.repository[aria-pressed='true'] {
  color: rgb(var(--v-theme-primary));
  opacity: 1;
}

.sessions {
  display: flex;
}

.sessions .v-btn {
  padding-inline: 8px;
}

.details {
  overflow: visible;
  padding: 0;
}

.details > * {
  flex: 0 0 240px;
  margin: 0;
}

.open {
  box-shadow: inset 0 2px rgb(var(--v-theme-primary));
}

.title {
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>

<i18n lang="yaml">
ja:
  runningAgents: 起動中のエージェント
  noRepository: その他
  details: 詳しい表示の切り替え
  toggleAll: クリックですべてをペインで開く / 1 つに戻す
en:
  runningAgents: Running agents
  noRepository: Other
  details: Toggle details
  toggleAll: Click to open all in panes, or to go back to one
</i18n>
