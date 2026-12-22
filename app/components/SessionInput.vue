<template>
  <v-footer app border="t">
    <v-textarea
      v-model="text"
      auto-grow
      density="compact"
      :disabled="waiting"
      :error-messages="failure && !waiting ? t(`failure.${failure}`) : undefined"
      :hint="waiting ? t('failure.waiting') : t('hint')"
      :label="t('label')"
      max-rows="8"
      persistent-hint
      :readonly="sending"
      rows="1"
      variant="outlined"
      @keydown.ctrl.enter.prevent="send"
      @keydown.meta.enter.prevent="send"
      @update:model-value="failure = null"
    >
      <template #append>
        <v-btn
          :aria-label="t('send')"
          color="primary"
          :disabled="waiting || !text.trim()"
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

  async function send () {
    if (sending.value || waiting.value || !text.value.trim()) {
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
  hint: Ctrl+Enter で送信
  send: 送信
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
  hint: Ctrl+Enter to send
  send: Send
  failure:
    invalid-text: The text is too long or has characters that cannot be sent
    not-running: This agent has ended
    waiting: The agent needs an answer. Reply in its terminal
    no-terminal: Cannot send because the agent is not running in tmux
    terminal-busy: The terminal is in use. Leave copy mode or other programs first
    not-accepted: Not sent, because the text did not appear in the input. Check the terminal
    failed: Could not send
</i18n>
