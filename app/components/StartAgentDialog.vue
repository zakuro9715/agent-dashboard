<template>
  <v-dialog v-model="open" max-width="520">
    <template #activator="{ props: activator }">
      <v-btn
        v-bind="activator"
        :aria-label="t('title')"
        icon="mdi-plus"
        size="small"
        :title="t('title')"
        variant="text"
      />
    </template>

    <v-form @submit.prevent="submit">
      <v-card :title="t('title')">
        <v-card-text>
          <v-select
            v-model="kind"
            :items="kinds"
            :label="t('kind')"
            variant="outlined"
          />

          <v-combobox
            v-model="cwd"
            :error-messages="failure ? t(`failure.${failure}`) : undefined"
            :hint="t('hint')"
            :items="directories"
            :label="t('directory')"
            persistent-hint
            variant="outlined"
            @update:model-value="failure = null"
          />
        </v-card-text>

        <v-card-actions>
          <v-btn :text="t('cancel')" @click="open = false" />

          <v-btn
            color="primary"
            :disabled="!cwd"
            :loading="starting"
            :text="t('start')"
            type="submit"
            variant="tonal"
          />
        </v-card-actions>
      </v-card>
    </v-form>
  </v-dialog>
</template>

<script setup lang="ts">
  const emit = defineEmits<{ started: [key: string] }>()

  const open = ref(false)
  const kind = ref<AgentKind>('claude')
  const cwd = ref<string | null>(null)
  const kinds = Object.entries(AGENT_KINDS).map(([value, { label }]) => ({ value, title: label }))

  const { data } = useAgents()
  const directories = computed(() =>
    [...new Set(data.value?.agents.flatMap(agent => [agent.repository, agent.cwd]))].filter(Boolean).toSorted())

  const { selectedKey } = usePanes()
  const { starting, failure, start } = useStartAgent()
  watch(open, () => {
    failure.value = null
    if (open.value) cwd.value = data.value?.agents.find(agent => agentKey(agent) === selectedKey.value)?.cwd ?? cwd.value
  })

  async function submit () {
    if (!cwd.value) return
    const key = await start({ kind: kind.value, cwd: cwd.value })
    if (!key) return
    open.value = false
    emit('started', key)
  }

  const { t } = useI18n({ useScope: 'local' })
</script>

<i18n lang="yaml">
ja:
  title: エージェントを起動
  kind: エージェント
  directory: ディレクトリ
  hint: ダッシュボードのサーバーを止めると、ここで起動したエージェントも終了します
  cancel: キャンセル
  start: 起動
  failure:
    invalid-directory: ディレクトリが見つかりません。絶対パスで入力してください
    not-installed: このエージェントのコマンドが見つかりません
    running: このセッションは別の場所で動いています
    failed: 起動できませんでした
en:
  title: Start an agent
  kind: Agent
  directory: Directory
  hint: Agents started here end when the server of the dashboard is stopped
  cancel: Cancel
  start: Start
  failure:
    invalid-directory: Directory not found. Enter an absolute path
    not-installed: Could not find the command of this agent
    running: This session is running elsewhere
    failed: Could not start the agent
</i18n>
