<template>
  <v-footer app border="t">
    <v-textarea
      ref="input"
      v-model="text"
      auto-grow
      :class="{ shell }"
      :color="shell ? 'warning' : undefined"
      density="compact"
      :disabled="waiting"
      :error-messages="failure && !waiting ? t(`failure.${failure}`) : undefined"
      :hint="hint"
      :label="shell ? t('shellLabel') : t('label')"
      max-rows="8"
      persistent-hint
      :readonly="sending"
      rows="1"
      variant="outlined"
      @keydown.ctrl.enter.prevent="send"
      @keydown.meta.enter.prevent="send"
      @update:model-value="failure = null"
    >
      <template #prepend>
        <v-btn
          :aria-label="t('toggleShell')"
          :aria-pressed="shell"
          :color="shell ? 'warning' : undefined"
          :disabled="waiting || sending"
          icon="mdi-console"
          size="small"
          :title="t('toggleShell')"
          :variant="shell ? 'tonal' : 'text'"
          @click="toggleShell"
        />
      </template>

      <template #append>
        <v-btn
          :aria-label="shell ? t('run') : t('send')"
          :color="shell ? 'warning' : 'primary'"
          :disabled="waiting || !hasContent"
          icon="mdi-send"
          :loading="sending"
          size="small"
          variant="text"
          @click="send"
        />
      </template>
    </v-textarea>
  </v-footer>
</template>

<script setup lang="ts">
  const props = defineProps<{ agent: AgentSummary }>()
  const emit = defineEmits<{ sent: [] }>()

  const text = ref('')
  const sending = ref(false)
  const failure = ref<SendFailure | null>(null)
  const waiting = computed(() => props.agent.status === 'waiting')

  // As in the agents' own inputs, a leading `!` marks a shell command.
  const shell = computed(() => text.value.trimStart().startsWith('!'))
  const hasContent = computed(() => text.value.trim().replace(/^!/, '').trim() !== '')
  const input = useTemplateRef('input')

  function toggleShell () {
    text.value = shell.value ? text.value.trimStart().slice(1).trimStart() : `!${text.value}`
    failure.value = null
    input.value?.focus()
  }

  const hint = computed(() => {
    if (waiting.value) {
      return t('failure.waiting')
    }
    if (!shell.value) {
      return t('hint')
    }
    // agy does not log these commands, so the session cannot show them.
    return props.agent.kind === 'agy' ? `${t('shellHint')} ${t('shellTerminalOnly')}` : t('shellHint')
  })

  async function send () {
    if (sending.value || waiting.value || !hasContent.value) {
      return
    }
    sending.value = true
    failure.value = null
    try {
      const { kind, id } = props.agent
      await $fetch(`/api/agents/${kind}/${encodeURIComponent(id)}`, { method: 'POST', body: { text: text.value } })
      text.value = ''
      emit('sent')
    } catch (error) {
      const response = (error as { data?: { data?: { reason?: SendFailure } } }).data
      failure.value = response?.data?.reason ?? 'failed'
    } finally {
      sending.value = false
    }
  }

  const { t } = useI18n({ useScope: 'local' })
</script>

<style scoped>
.shell :deep(textarea) {
  font-family: 'Roboto Mono', monospace;
}
</style>

<i18n lang="yaml">
ja:
  label: メッセージまたはコマンド
  hint: Ctrl+Enter で送信。先頭に ! を付けるとシェルコマンド
  shellLabel: シェルコマンド
  shellHint: Ctrl+Enter で実行（権限確認・サンドボックスなし）。
  shellTerminalOnly: 結果はターミナルにだけ表示
  toggleShell: シェルコマンドの切り替え
  send: 送信
  run: 実行
  failure:
    invalid-text: 送信できない文字が含まれているか、長すぎます
    not-running: このエージェントは終了しています
    waiting: 確認待ちです。ターミナルで回答してください
    no-terminal: tmux の中で動いていないため送信できません
    terminal-busy: ターミナルが別の操作中です。コピーモードなどを終了してください
    not-accepted: 入力欄に反映されなかったため送信していません。ターミナルを確認してください
    failed: 送信できませんでした
en:
  label: Message or command
  hint: Ctrl+Enter to send. Start with ! for a shell command
  shellLabel: Shell command
  shellHint: Ctrl+Enter to run, without the agent's permission prompts or sandbox.
  shellTerminalOnly: The result only shows up in the terminal.
  toggleShell: Toggle shell command
  send: Send
  run: Run
  failure:
    invalid-text: The text is too long or has characters that cannot be sent
    not-running: This agent has ended
    waiting: The agent needs an answer. Reply in its terminal
    no-terminal: Cannot send because the agent is not running in tmux
    terminal-busy: The terminal is in use. Leave copy mode or other programs first
    not-accepted: Not sent, because the text did not appear in the input. Check the terminal
    failed: Could not send
</i18n>
