<template>
  <v-footer app border="t" class="pa-1">
    <v-slide-group
      ref="group"
      :aria-label="t('runningAgents')"
      class="flex-1-1-0"
      role="navigation"
      show-arrows
    >
      <!-- The slide group handles focus and keys for direct children only, so the browser's behavior is kept here. -->
      <section
        v-for="({ repository, agents: members }, index) in groups"
        :key="repository"
        class="d-flex flex-column align-start px-1"
        :class="{ 'border-s': index > 0 }"
        @focusin.stop
        @keydown.stop
      >
        <!-- Stays in view while the sessions of a wide group are scrolled. -->
        <v-btn
          :append-icon="!mobile && members.length > 1 ? 'mdi-view-split-vertical' : undefined"
          :aria-pressed="isShowing(openKeys, members.map(agentKey))"
          class="position-sticky left-0"
          :color="isShowing(openKeys, members.map(agentKey)) ? 'primary' : undefined"
          :readonly="mobile"
          size="x-small"
          :text="repository.split('/').pop() || t('noRepository')"
          :title="mobile ? repository : `${repository}\n${t('toggleAll')}`"
          variant="text"
          @click="mobile || emit('toggle-all', members.map(agentKey))"
        />

        <v-list v-if="expanded" class="d-flex pa-0 overflow-visible" lines="two" nav>
          <AgentListItem
            v-for="agent in members"
            :key="agentKey(agent)"
            :active="agentKey(agent) === selectedKey"
            :agent="agent"
            :aria-current="agentKey(agent) === selectedKey"
            class="flex-0-0 ma-0"
            :open="openKeys.includes(agentKey(agent))"
            width="240"
            @click="emit('select', agentKey(agent), $event.ctrlKey || $event.metaKey)"
          />
        </v-list>

        <div v-else class="d-flex">
          <v-btn
            v-for="agent in members"
            :key="agentKey(agent)"
            :active="agentKey(agent) === selectedKey || openKeys.includes(agentKey(agent))"
            :aria-current="agentKey(agent) === selectedKey"
            class="px-2"
            :color="agentKey(agent) === selectedKey ? 'primary' : undefined"
            :prepend-icon="AGENT_KINDS[agent.kind].icon"
            size="small"
            :title="`${agent.title}\n${agent.cwd}`"
            variant="text"
            @click="emit('select', agentKey(agent), $event.ctrlKey || $event.metaKey)"
          >
            <v-sheet class="text-truncate" color="transparent" max-width="120">{{ agent.title }}</v-sheet>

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
