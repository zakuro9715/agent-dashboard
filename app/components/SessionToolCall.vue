<template>
  <v-expansion-panels v-model="opened" flat>
    <v-expansion-panel>
      <v-expansion-panel-title>
        <v-icon
          :color="tool.isError ? 'error' : undefined"
          :icon="tool.isError ? 'mdi-alert-circle-outline' : tool.byUser ? 'mdi-console' : 'mdi-wrench-outline'"
          size="small"
          start
        />

        <v-list-item-title>
          <strong>{{ tool.name }}</strong>
          <template v-if="tool.running"> ({{ t('running') }})</template>
          <template v-else-if="tool.isError"> ({{ t('error') }})</template>
          {{ tool.summary }}
        </v-list-item-title>
      </v-expansion-panel-title>

      <v-expansion-panel-text>
        <!-- The title already shows short commands completely. -->
        <template v-if="!tool.byUser || tool.input !== tool.summary">
          <v-list-subheader>{{ t('input') }}</v-list-subheader>

          <v-sheet class="overflow-auto" max-height="400">
            <v-code class="text-pre-wrap text-break" tag="pre">{{ tool.input }}</v-code>
          </v-sheet>
        </template>

        <v-list-subheader v-if="tool.inputTruncated">{{ t('truncated') }}</v-list-subheader>

        <v-list-subheader>{{ t('output') }}</v-list-subheader>

        <v-sheet class="overflow-auto" max-height="400">
          <v-code class="text-pre-wrap text-break" tag="pre">{{ output }}</v-code>
        </v-sheet>

        <v-list-subheader v-if="tool.outputTruncated">{{ t('truncated') }}</v-list-subheader>

        <v-btn
          v-if="tool.running"
          class="mt-3"
          color="error"
          :loading="stopping"
          prepend-icon="mdi-stop"
          size="small"
          :text="t('stop')"
          variant="tonal"
          @click="stop"
        />
      </v-expansion-panel-text>
    </v-expansion-panel>
  </v-expansion-panels>
</template>

<script setup lang="ts">
  const props = defineProps<{ tool: ToolEntry }>()

  // Users run commands to see the result, while the tools of agents are details.
  const opened = ref(props.tool.byUser ? 0 : undefined)

  const { t } = useI18n({ useScope: 'local' })
  const output = computed(() =>
    props.tool.output === undefined || (props.tool.running && !props.tool.output) ? t('noResult') : props.tool.output || t('emptyOutput'))

  // Stays set until the next poll shows that the command has ended.
  const stopping = ref(false)

  async function stop () {
    stopping.value = true
    try {
      await $fetch(`/api/commands/${props.tool.id}`, { method: 'DELETE' })
    } catch {
      stopping.value = false
    }
  }
</script>

<i18n lang="yaml">
ja:
  input: 入力
  output: 結果
  error: エラー
  running: 実行中
  stop: 停止
  noResult: 結果はまだありません
  emptyOutput: 出力なし
  truncated: 長いため以降を省略しています
en:
  input: Input
  output: Result
  error: Error
  running: running
  stop: Stop
  noResult: No result yet
  emptyOutput: No output
  truncated: The rest is not shown because it is too long
</i18n>
