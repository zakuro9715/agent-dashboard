<template>
  <v-app-bar border="b" flat>
    <v-list-item v-if="data" :subtitle="data.agent.cwd" :title="data.agent.title" width="100%">
      <template #append>
        <AgentStatusChip v-if="!ended" :status="data.agent.status" />
      </template>
    </v-list-item>
  </v-app-bar>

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

        <v-col v-else :cols="entry.role === 'user' ? 10 : 12" md="10" :offset="entry.role === 'user' ? 2 : 0">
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

  <SessionInput v-if="data && !ended" :agent="data.agent" @sent="followBottom" />
</template>

<script setup lang="ts">
  const props = defineProps<{ agentKey: string }>()

  const { data, error } = usePolling(() => {
    const separator = props.agentKey.indexOf(':')
    const kind = encodeURIComponent(props.agentKey.slice(0, separator))
    const id = encodeURIComponent(props.agentKey.slice(separator + 1))
    return $fetch<SessionResponse>(`/api/agents/${kind}/${id}`)
  })

  const ended = computed(() => (error.value as { statusCode?: number } | null)?.statusCode === 404)

  // The window scrolls the session, while the agent list scrolls in its own drawer.
  let atBottom = true
  let lastScrollY = 0

  function onScroll () {
    const page = document.documentElement
    const nearBottom = page.scrollHeight - window.scrollY - window.innerHeight < 40
    // Content can also grow below the window, so only scrolling up stops following.
    if (nearBottom) atBottom = true
    else if (window.scrollY < lastScrollY) atBottom = false
    lastScrollY = window.scrollY
  }

  function followBottom () {
    atBottom = true
    window.scrollTo(0, document.documentElement.scrollHeight)
  }

  onMounted(() => window.addEventListener('scroll', onScroll, { passive: true }))
  onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))

  watch(data, () => {
    if (atBottom) window.scrollTo(0, document.documentElement.scrollHeight)
  }, { flush: 'post' })

  const { t } = useI18n({ useScope: 'local' })
</script>

<style scoped>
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
  role:
    user: ユーザー
    assistant: エージェント
en:
  sessionError: Could not load the session. Retrying.
  ended: This agent has ended
  omitted: '{count} earlier entries are not shown'
  noMessages: No messages yet
  role:
    user: User
    assistant: Agent
</i18n>
