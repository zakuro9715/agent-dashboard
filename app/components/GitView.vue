<template>
  <v-sheet class="d-flex flex-column overflow-hidden" color="background">
    <v-progress-linear v-if="!data && !error" indeterminate />

    <v-alert
      v-if="error"
      class="flex-0-0"
      density="compact"
      :text="t('loadFailed')"
      tile
      type="error"
      variant="tonal"
    />

    <v-empty-state v-if="data && !status" icon="mdi-source-branch-remove" :title="t('noRepository')" />

    <GitScreen
      v-if="status"
      class="flex-1-1-0"
      :diffs="diffs"
      :status="status"
      @action="act"
    />

    <v-alert
      v-if="failure || committed"
      class="flex-0-0 text-pre-wrap text-break overflow-y-auto"
      closable
      density="compact"
      max-height="200"
      :text="failure || t('committed')"
      tile
      :type="failure ? 'error' : 'success'"
      variant="tonal"
      @click:close="clearResult"
    />

    <v-footer v-if="status" border="t" class="flex-0-0">
      <v-textarea
        v-model="message"
        auto-grow
        density="compact"
        :hint="stagedFiles.length === 0 ? t('nothingStaged') : t('hint')"
        :label="t('message')"
        max-rows="8"
        persistent-hint
        :readonly="committing"
        rows="1"
        variant="outlined"
        @keydown.ctrl.enter.prevent="commit"
        @keydown.meta.enter.prevent="commit"
      >
        <template #append>
          <v-btn
            color="primary"
            :disabled="!canCommit"
            :loading="committing"
            :text="t('commit')"
            variant="tonal"
            @click="commit"
          />
        </template>
      </v-textarea>
    </v-footer>
  </v-sheet>
</template>

<script setup lang="ts">
  const props = defineProps<{ sessionKey: string, visible: boolean }>()

  const url = computed(() => `${agentUrl(props.sessionKey)}/git`)
  const opened = new Set<string>()
  const { data, error, refresh } = usePolling(load, 2000, () => props.visible)

  /** Loads the status and the opened diffs together, so that they match. */
  async function load () {
    const { status } = await $fetch<{ status: GitStatus | null }>(url.value)
    const paths = status?.files.map(file => file.path).filter(path => opened.has(path)) ?? []
    const diffs = await Promise.all(paths.map(async path =>
      [path, await $fetch<GitDiff>(`${url.value}/diff`, { query: { path } }).catch(() => null)] as const))
    return { status, diffs: new Map(diffs) }
  }

  const status = computed(() => data.value?.status)
  const diffs = computed(() => data.value?.diffs ?? new Map<string, GitDiff | null>())
  const stagedFiles = computed(() => status.value?.files.filter(file => file.staged) ?? [])

  function act (action: GitAction) {
    if (action.type === 'stage') {
      if (action.files.length > 0) stage(action.files, action.stage)
      return
    }
    if (!opened.delete(action.path)) opened.add(action.path)
    refresh()
  }

  const staging = ref(false)
  const committing = ref(false)
  const pending = computed(() => staging.value || committing.value)
  const failure = ref('')
  const committed = ref(false)
  const message = ref('')
  const canCommit = computed(() => !pending.value && stagedFiles.value.length > 0 && message.value.trim() !== '')

  function clearResult () {
    failure.value = ''
    committed.value = false
  }

  async function post (action: 'stage' | 'commit', body: object): Promise<boolean> {
    clearResult()
    try {
      await $fetch(`${url.value}/${action}`, { method: 'POST', body })
      return true
    } catch (error) {
      const reason = (error as { data?: { data?: GitFailure } }).data?.data
      failure.value = reason?.reason === 'git' && reason.message
        ? reason.message
        : t(reason?.reason === 'changed' ? 'changed' : 'failed')
      return false
    } finally {
      await refresh()
    }
  }

  async function stage (files: GitFile[], stage: boolean) {
    if (pending.value) return
    staging.value = true
    await post('stage', { paths: files.map(file => file.path), stage })
    staging.value = false
  }

  async function commit () {
    if (!canCommit.value) return
    committing.value = true
    if (await post('commit', { message: message.value, staged: stagedFiles.value.map(file => file.path) })) {
      message.value = ''
      committed.value = true
    }
    committing.value = false
  }

  const { t } = useI18n({ useScope: 'local' })
</script>

<i18n lang="yaml">
ja:
  loadFailed: Git の状態を取得できませんでした
  noRepository: Git リポジトリではありません
  message: コミットメッセージ
  hint: Ctrl+Enter でコミット
  nothingStaged: コミットするファイルを選択してください
  commit: コミット
  committed: コミットしました
  changed: ステージされたファイルが変わったため、コミットしていません。確認してもう一度実行してください
  failed: 操作に失敗しました
en:
  loadFailed: Could not load the Git status
  noRepository: Not a Git repository
  message: Commit message
  hint: Ctrl+Enter to commit
  nothingStaged: Select files to commit
  commit: Commit
  committed: Committed
  changed: Not committed, because the staged files have changed. Check them and try again
  failed: The operation failed
</i18n>
