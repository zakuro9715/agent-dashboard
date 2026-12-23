<template>
  <v-footer border="t" class="flex-0-0">
    <v-textarea
      ref="input"
      v-model="text"
      auto-grow
      :class="{ 'text-mono': shell }"
      :color="shell ? 'warning' : undefined"
      density="compact"
      :error-messages="failure && !blocked ? t(`failure.${failure}`) : undefined"
      :hint="hint"
      :label="shell ? t('shellLabel') : t('label')"
      max-rows="8"
      persistent-hint
      :readonly="sending"
      rows="1"
      variant="outlined"
      @keydown.enter="pressEnter"
      @update:model-value="failure = null"
    >
      <template #prepend>
        <v-btn
          :aria-label="t('toggleShell')"
          :aria-pressed="shell"
          :color="shell ? 'warning' : undefined"
          :disabled="sending"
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
          :disabled="blocked || !hasContent"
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
  // As in the agents' own inputs, a leading `!` marks a shell command.
  const shell = computed(() => text.value.trimStart().startsWith('!'))
  /** Only the terminal can answer an agent's question, but shell commands do not involve the agent. */
  const blocked = computed(() => !shell.value && props.agent.status === 'waiting')
  const hasContent = computed(() => text.value.trim().replace(/^!/, '').trim() !== '')
  const input = useTemplateRef('input')

  function toggleShell () {
    text.value = shell.value ? text.value.trimStart().slice(1).trimStart() : `!${text.value}`
    failure.value = null
    input.value?.focus()
  }

  function pressEnter (event: KeyboardEvent) {
    // This Enter confirms the text of an input method. Safari only tells by the key code.
    // eslint-disable-next-line unicorn/prefer-keyboard-event-key
    if (event.isComposing || event.keyCode === 229) return
    // Browsers insert the line break for Shift themselves.
    if (event.shiftKey) return
    event.preventDefault()
    if (event.ctrlKey || event.metaKey) {
      // Unlike changing the value, this keeps the cursor and undo. There is no replacement for it.
      document.execCommand('insertText', false, '\n')
    } else if (!event.repeat) {
      send()
    }
  }

  const hint = computed(() => {
    if (blocked.value) {
      return t('failure.waiting')
    }
    return shell.value ? t('shellHint', { directory: props.agent.cwd }) : t('hint')
  })

  async function send () {
    if (sending.value || blocked.value || !hasContent.value) {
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

<i18n lang="yaml">
ja:
  label: メッセージまたはコマンド
  hint: Enter で送信、Ctrl+Enter で改行。
  shellLabel: シェルコマンド
  shellHint: 'Enter で実行、Ctrl+Enter で改行。{directory}'
  toggleShell: シェルコマンドの切り替え
  send: 送信
  run: 実行
  failure:
    invalid-text: 送信できない文字が含まれているか、長すぎます
    not-running: このエージェントは終了しています
    waiting: 確認待ちです。「エージェント」タブかターミナルで回答してください
    no-terminal: 別の端末で動いているため送信できません。「エージェント」タブからここで開けます
    terminal-busy: ターミナルが別の操作中です。コピーモードなどを終了してください
    not-accepted: 入力欄に反映されなかったため送信していません。ターミナルを確認してください
    failed: 送信できませんでした
en:
  label: Message or command
  hint: Enter to send, Ctrl+Enter for a new line.
  shellLabel: Shell command
  shellHint: 'Enter to run, Ctrl+Enter for a new line. {directory}'
  toggleShell: Toggle shell command
  send: Send
  run: Run
  failure:
    invalid-text: The text is too long or has characters that cannot be sent
    not-running: This agent has ended
    waiting: The agent needs an answer. Reply in the Agent tab or in its terminal
    no-terminal: Cannot send because the agent runs in another terminal. The Agent tab can open it here
    terminal-busy: The terminal is in use. Leave copy mode or other programs first
    not-accepted: Not sent, because the text did not appear in the input. Check the terminal
    failed: Could not send
</i18n>
