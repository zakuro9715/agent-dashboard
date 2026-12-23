<template>
  <v-sheet
    ref="pane"
    :aria-label="data?.agent.title"
    border="e"
    class="d-flex flex-column"
    color="background"
    tag="section"
  >
    <v-list-item
      :active="active"
      border="b"
      class="flex-0-0 bg-surface"
      color="primary"
      density="compact"
      :title="data?.agent.title"
    >
      <AgentPath :path="data?.agent.cwd ?? ''" />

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

    <v-tabs
      v-model="tab"
      border="b"
      class="flex-0-0"
      color="primary"
      density="compact"
    >
      <v-tab prepend-icon="mdi-message-outline" size="small" :text="t('conversation')" value="conversation" />
      <v-tab prepend-icon="mdi-monitor" size="small" :text="t('screen')" value="screen" />
      <v-tab prepend-icon="mdi-console" size="small" :text="t('terminal')" value="terminal" />
      <v-tab prepend-icon="mdi-source-branch" size="small" text="Git" value="git" />
    </v-tabs>

    <!-- These stay mounted once they were opened, so that switching tabs keeps their content. -->
    <AgentScreen
      v-if="screenOpened"
      v-show="tab === 'screen'"
      :key="screenVersion"
      class="flex-1-1-0"
      :session-key="sessionKey"
      :visible="tab === 'screen'"
      @move="moveHere"
    />

    <v-dialog v-model="confirming" max-width="480">
      <v-card :title="t('moveTitle')">
        <v-card-text>
          <p>{{ t('moveText') }}</p>
          <p v-if="data?.agent.status === 'busy'" class="mt-2 text-warning">{{ t('moveBusy') }}</p>
        </v-card-text>

        <v-card-actions>
          <v-btn :text="t('cancel')" @click="confirming = false" />
          <v-btn color="primary" :text="t('move')" variant="tonal" @click="resume(true)" />
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-snackbar color="error" :model-value="!!failure" :text="t('startFailed')" @update:model-value="failure = null" />

    <TerminalView
      v-if="terminalOpened"
      v-show="tab === 'terminal'"
      class="flex-1-1-0"
      :session-key="sessionKey"
      :visible="tab === 'terminal'"
    />

    <GitView
      v-if="gitOpened"
      v-show="tab === 'git'"
      class="flex-1-1-0"
      :session-key="sessionKey"
      :visible="tab === 'git'"
    />

    <div v-show="tab === 'conversation'" ref="scroller" class="flex-1-1-0 overflow-y-auto" @scroll.passive="onScroll">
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
                :class="{ 'ms-auto': entry.role === 'user' }"
                :color="entry.role === 'user' ? 'primary' : 'secondary'"
                max-width="900"
                role="article"
                variant="tonal"
              >
                <v-card-text v-if="entry.role === 'user'" class="text-pre-wrap text-break">{{ entry.text }}</v-card-text>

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
            >
              <template v-if="ended && data && hasSession" #append>
                <v-btn
                  :loading="starting"
                  size="small"
                  :text="t('resume')"
                  variant="text"
                  @click="resume()"
                />
              </template>
            </v-alert>
          </v-col>
        </v-row>
      </v-container>
    </div>

    <SessionInput v-if="data && !ended" v-show="tab === 'conversation'" :agent="data.agent" @sent="onSent" />
  </v-sheet>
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
  const emit = defineEmits<{ close: [], open: [key: string], rename: [key: string] }>()

  const { data, error, refresh } = usePolling(() => $fetch<SessionResponse>(agentUrl(props.sessionKey)))

  const ended = computed(() => (error.value as { statusCode?: number } | null)?.statusCode === 404)

  const { panes } = usePanes()
  const { data: agents } = useAgents()
  const otherAgents = computed(() =>
    sortByDirectory(agents.value?.agents ?? []).filter(agent => !panes.value.keys.includes(agentKey(agent))))

  const { started, starting, failure, start } = useStartAgent()
  const isNew = started.value.includes(props.sessionKey)
  const tab = ref<'conversation' | 'screen' | 'terminal' | 'git'>(isNew ? 'screen' : 'conversation')
  const screenOpened = ref(isNew)
  const screenVersion = ref(0)
  const terminalOpened = ref(false)
  const gitOpened = ref(false)
  watch(tab, () => {
    if (tab.value === 'screen') screenOpened.value = true
    if (tab.value === 'terminal') terminalOpened.value = true
    if (tab.value === 'git') gitOpened.value = true
  })

  // Agents get their id with their first session. Before that, they are known by their process.
  const hasSession = computed(() => !props.sessionKey.includes(':pid-'))
  watch(data, value => {
    if (!value || agentKey(value.agent) === props.sessionKey) return
    started.value = [...started.value, agentKey(value.agent)]
    emit('rename', agentKey(value.agent))
  })

  const confirming = ref(false)

  function moveHere () {
    // Only Codex can show a session in several terminals.
    if (data.value?.agent.kind === 'codex') resume()
    else confirming.value = true
  }

  /** Continues the session in a terminal of the dashboard. */
  async function resume (takeover = false) {
    confirming.value = false
    if (!data.value) return
    const { kind, id, cwd } = data.value.agent
    if (!await start({ kind, cwd, resume: id, takeover })) return
    screenVersion.value++
    tab.value = 'screen'
    refresh()
  }

  const pane = useTemplateRef('pane')

  // Many panes do not fit at once. A pane under the pointer stays put, as moving it would break the click.
  function showActive () {
    if (props.active && !pane.value?.$el.matches(':hover')) pane.value?.$el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  onMounted(showActive)
  watch(() => props.active, showActive, { flush: 'post' })

  const scroller = useTemplateRef('scroller')
  let atBottom = true
  let lastScrollTop = 0

  function onScroll () {
    // The last scroll event can arrive after the pane was closed or hidden.
    if (!scroller.value?.clientHeight) return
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

  function onSent () {
    followBottom()
    refresh()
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

<i18n lang="yaml">
ja:
  sessionError: セッションを取得できませんでした。再試行しています。
  ended: このエージェントは終了しました
  omitted: '以前の {count} 件は省略されています'
  noMessages: まだ会話はありません
  conversation: 会話
  screen: エージェント
  terminal: ターミナル
  resume: ここで再開
  startFailed: ここで開けませんでした
  moveTitle: ここで開き直しますか？
  moveText: 別の端末で動いているエージェントを終了し、同じ会話をダッシュボードで再開します。サーバーを止めると、このエージェントも終了します。
  moveBusy: 処理中です。進行中の作業は中断されます。
  move: 終了してここで開く
  cancel: キャンセル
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
  conversation: Conversation
  screen: Agent
  terminal: Terminal
  resume: Resume here
  startFailed: Could not open it here
  moveTitle: Reopen here?
  moveText: This ends the agent in its other terminal and resumes the same conversation in the dashboard. It will end when the server is stopped.
  moveBusy: The agent is busy. Its current work will be interrupted.
  move: End it and open here
  cancel: Cancel
  addPane: Add pane
  addPaneHint: Open in a new pane (or Ctrl+click in a list)
  closePane: Close pane
  role:
    user: User
    assistant: Agent
</i18n>
