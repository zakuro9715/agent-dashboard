<template>
  <v-expansion-panels flat>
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
          <template v-if="tool.isError"> ({{ t('error') }})</template>
          {{ tool.summary }}
        </v-list-item-title>
      </v-expansion-panel-title>

      <v-expansion-panel-text>
        <v-list-subheader>{{ t('input') }}</v-list-subheader>
        <v-code class="code" tag="pre">{{ tool.input }}</v-code>
        <v-list-subheader v-if="tool.inputTruncated">{{ t('truncated') }}</v-list-subheader>

        <v-list-subheader>{{ t('output') }}</v-list-subheader>
        <v-code class="code" tag="pre">{{ output }}</v-code>
        <v-list-subheader v-if="tool.outputTruncated">{{ t('truncated') }}</v-list-subheader>
      </v-expansion-panel-text>
    </v-expansion-panel>
  </v-expansion-panels>
</template>

<script setup lang="ts">
  const props = defineProps<{ tool: ToolEntry }>()

  const { t } = useI18n({ useScope: 'local' })
  const output = computed(() =>
    props.tool.output === undefined ? t('noResult') : props.tool.output || t('emptyOutput'))
</script>

<style scoped>
/* Wraps long lines and limits the height. Vuetify has no props for these. */
.code {
  max-height: 24rem;
  overflow: auto;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
</style>

<i18n lang="yaml">
ja:
  input: 入力
  output: 結果
  error: エラー
  noResult: 結果はまだありません
  emptyOutput: 出力なし
  truncated: 長いため以降を省略しています
en:
  input: Input
  output: Result
  error: Error
  noResult: No result yet
  emptyOutput: No output
  truncated: The rest is not shown because it is too long
</i18n>
