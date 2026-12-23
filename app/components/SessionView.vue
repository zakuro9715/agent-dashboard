<template>
  <section ref="pane" :aria-label="data?.agent.title" class="pane" :class="{ active }">
    <header>
      <v-list-item density="compact" :title="data?.agent.title">
        <v-list-item-subtitle class="path" :title="data?.agent.cwd">
          <bdi dir="ltr">{{ data?.agent.cwd }}</bdi>
        </v-list-item-subtitle>

        <template #append>
          <AgentStatusChip v-if="data && !ended" :status="data.agent.status" />

          <v-menu v-if="splittable" location="bottom end">
            <template #activator="{ props: activator }">
              <v-btn
                v-bind="activator"
                :aria-label="t('addPane')"
                :disabled="panes.keys.length >= MAX_PANES || otherAgents.length === 0"
                icon="mdi-view-split-vertical"
                size="small"
                :title="t('addPane')"
                variant="text"
              />
            </template>

            <v-list density="compact" max-width="360">
              <v-list-subheader>{{ t('addPaneHint') }}</v-list-subheader>

              <v-list-item
                v-for="agent in otherAgents"
                :key="agentKey(agent)"
                :subtitle="agent.cwd"
                :title="agent.title"
                @click="emit('open', agentKey(agent))"
              >
                <template #prepend>
                  <v-icon :icon="AGENT_KINDS[agent.kind].icon" size="16" />
                </template>
              </v-list-item>
            </v-list>
          </v-menu>

          <v-btn
            v-if="closable"
            :aria-label="t('closePane')"
            icon="mdi-close"
            size="small"
            :title="t('closePane')"
            variant="text"
            @click="emit('close')"
            @focusin.stop
            @pointerdown.stop
          />
        </template>
      </v-list-item>
    </header>

    <div ref="scroller" class="scroller" @scroll.passive="onScroll">
      <v-progress-linear v-if="!data && !error" indeterminate />

      <v-container fluid>
        <v-row gap="4">
          <v-col v-if="data?.omitted" cols="12">
            <v-divider>{{ t('omitted', { count: data.omitted }) }}</v-divider>
          </v-col>

          <v-col v-if="data?.entries.length === 0" cols="12">
            <v-empty-state icon="mdi-message-outline" :title="t('noMessages')" />
          </v-col>

          <template v-for="entry in data?.entries ?? []" :key="entry.id">
            <v-col v-if="entry.type === 'tool'" :cols="entry.byUser ? 10 : 12" :offset="entry.byUser ? 2 : 0">
              <SessionToolCall :tool="entry" />
            </v-col>

            <v-col v-else :cols="entry.role === 'user' || wide ? 10 : 12" :offset="entry.role === 'user' ? 2 : 0">
              <v-card
                :aria-label="t(`role.${entry.role}`)"
                :color="entry.role === 'user' ? 'primary' : 'secondary'"
                role="article"
                variant="tonal"
              >
                <v-card-text v-if="entry.role === 'user'" class="message">{{ entry.text }}</v-card-text>

                <v-card-text v-else>
                  <MarkdownText :text="entry.text" />
                </v-card-text>
              </v-card>
            </v-col>
          </template>

          <v-col v-if="error" cols="12">
            <v-alert
              density="compact"
              :text="ended ? t('ended') : t('sessionError')"
              :type="ended ? 'info' : 'error'"
              variant="tonal"
            />
          </v-col>
        </v-row>
      </v-container>
    </div>

    <SessionInput v-if="data && !ended" :agent="data.agent" class="input" @sent="followBottom" />
  </section>
</template>

<script setup lang="ts">
  const props = defineProps<{
    sessionKey: string
    /** Marks the pane that the agent lists act on */
    active: boolean
    closable: boolean
    /** Whether there is room for another pane */
    splittable: boolean
    /** Leaves space beside the messages, to tell the two sides apart */
    wide: boolean
  }>()
  const emit = defineEmits<{ close: [], open: [key: string] }>()

  const { data, error } = usePolling(() => {
    const separator = props.sessionKey.indexOf(':')
    const kind = encodeURIComponent(props.sessionKey.slice(0, separator))
    const id = encodeURIComponent(props.sessionKey.slice(separator + 1))
    return $fetch<SessionResponse>(`/api/agents/${kind}/${id}`)
  })

  const ended = computed(() => (error.value as { statusCode?: number } | null)?.statusCode === 404)

  const { panes } = usePanes()
  const { data: agents } = useAgents()
  const otherAgents = computed(() =>
    sortByDirectory(agents.value?.agents ?? []).filter(agent => !panes.value.keys.includes(agentKey(agent))))

  const pane = useTemplateRef('pane')

  // Many panes do not fit at once. A pane under the pointer stays put, as moving it would break the click.
  function showActive () {
    if (props.active && !pane.value?.matches(':hover')) pane.value?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  onMounted(showActive)
  watch(() => props.active, showActive, { flush: 'post' })

  const scroller = useTemplateRef('scroller')
  let atBottom = true
  let lastScrollTop = 0

  function onScroll () {
    // The last scroll event can arrive after the pane was closed.
    if (!scroller.value) return
    const { scrollHeight, scrollTop, clientHeight } = scroller.value
    // Content can also grow below the visible part, so only scrolling up stops following.
    if (scrollHeight - scrollTop - clientHeight < 40) atBottom = true
    else if (scrollTop < lastScrollTop) atBottom = false
    lastScrollTop = scrollTop
  }

  function keepBottom () {
    if (atBottom) scroller.value?.scrollTo(0, scroller.value.scrollHeight)
  }

  function followBottom () {
    atBottom = true
    keepBottom()
  }

  watch(data, keepBottom, { flush: 'post' })

  // The visible part shrinks when the input grows or another pane opens.
  let resizeObserver: ResizeObserver | undefined
  onMounted(() => {
    resizeObserver = new ResizeObserver(keepBottom)
    resizeObserver.observe(scroller.value!)
  })
  onBeforeUnmount(() => resizeObserver?.disconnect())

  const { t } = useI18n({ useScope: 'local' })
</script>

<style scoped>
.pane {
  background: rgb(var(--v-theme-background));
  display: flex;
  flex-direction: column;
  min-width: 0;
}

header {
  background: rgb(var(--v-theme-surface));
  border-block-end: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.active > header {
  box-shadow: inset 0 2px rgb(var(--v-theme-primary));
}

/* One line that keeps the end of the path, as in the agent list. */
.path {
  direction: rtl;
  display: block;
  text-align: left;
  white-space: nowrap;
}

.scroller {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.input {
  border-block-start: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
  flex: none;
}

/* Keeps the line breaks of what the user typed. Vuetify has no prop for this. */
.message {
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
</style>

<i18n lang="yaml">
ja:
  sessionError: セッションを取得できませんでした。再試行しています。
  ended: このエージェントは終了しました
  omitted: '以前の {count} 件は省略されています'
  noMessages: まだ会話はありません
  addPane: ペインを追加
  addPaneHint: 新しいペインで開く（一覧を Ctrl+クリックでも可）
  closePane: ペインを閉じる
  role:
    user: ユーザー
    assistant: エージェント
en:
  sessionError: Could not load the session. Retrying.
  ended: This agent has ended
  omitted: '{count} earlier entries are not shown'
  noMessages: No messages yet
  addPane: Add pane
  addPaneHint: Open in a new pane (or Ctrl+click in a list)
  closePane: Close pane
  role:
    user: User
    assistant: Agent
</i18n>
