<template>
  <v-sheet class="d-flex flex-column overflow-hidden" color="background">
    <v-progress-linear v-if="(!data && !error) || pushing" class="flex-0-0" indeterminate />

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
      v-if="failure || success"
      class="flex-0-0 text-pre-wrap text-break overflow-y-auto"
      closable
      density="compact"
      max-height="200"
      :text="failure || success"
      tile
      :type="failure ? 'error' : 'success'"
      variant="tonal"
      @click:close="clearResult"
    />

    <v-dialog :max-width="480" :model-value="!!confirming" @update:model-value="confirming = null">
      <v-card v-if="confirming" :title="t('pushTitle', { target: confirming.target })">
        <v-card-text>
          <p>{{ confirming.ahead === null ? t('pushNew') : t('pushCount', { count: confirming.ahead }) }}</p>
          <p v-if="confirming.behind > 0" class="mt-2 text-warning">{{ t('pushBehind', { count: confirming.behind }) }}</p>
        </v-card-text>

        <v-card-actions>
          <v-btn :text="t('cancel')" @click="confirming = null" />

          <v-btn
            color="primary"
            :text="t('push')"
            variant="tonal"
            @click="push(confirming)"
          />
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog :max-width="480" :model-value="!!discarding" @update:model-value="discarding = null">
      <v-card v-if="discarding" :title="t('discardTitle')">
        <v-card-text>
          <p class="text-mono text-break">{{ discarding.path }}</p>
          <p class="mt-2">{{ discarding.staged ? t('discardToStaged') : t('discardToCommit') }}</p>
          <p class="mt-2 text-error">{{ t('discardWarning') }}</p>
        </v-card-text>

        <v-card-actions>
          <v-btn :text="t('cancel')" @click="discarding = null" />
          <v-btn color="error" :text="t('discard')" variant="tonal" @click="discard(discarding)" />
        </v-card-actions>
      </v-card>
    </v-dialog>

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
    if (action.type === 'push') {
      if (!pending.value) confirming.value = status.value?.push ?? null
      return
    }
    if (action.type === 'discard') {
      if (!pending.value) discarding.value = action.file
      return
    }
    if (!opened.delete(action.path)) opened.add(action.path)
    refresh()
  }

  const staging = ref(false)
  const committing = ref(false)
  const pushing = ref(false)
  /** The push that the user is asked about */
  const confirming = ref<GitPush | null>(null)
  /** The file whose changes the user is asked about */
  const discarding = ref<GitFile | null>(null)
  const pending = computed(() => staging.value || committing.value || pushing.value)
  const failure = ref('')
  const success = ref('')
  const message = ref('')
  const canCommit = computed(() => !pending.value && stagedFiles.value.length > 0 && message.value.trim() !== '')

  function clearResult () {
    failure.value = ''
    success.value = ''
  }

  async function post (action: 'stage' | 'commit' | 'push' | 'discard', body: object): Promise<boolean> {
    clearResult()
    try {
      await $fetch(`${url.value}/${action}`, { method: 'POST', body })
      return true
    } catch (error) {
      const reason = (error as { data?: { data?: GitFailure } }).data?.data
      failure.value = reason?.reason === 'git' && reason.message
        ? reason.message
        : t(reason?.reason === 'changed' ? `changed.${action}` : 'failed')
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
      success.value = t('committed')
    }
    committing.value = false
  }

  async function discard ({ path }: GitFile) {
    discarding.value = null
    if (pending.value) return
    staging.value = true
    if (await post('discard', { path })) success.value = t('discarded', { path })
    staging.value = false
  }

  async function push ({ target, head }: GitPush) {
    confirming.value = null
    if (pending.value) return
    pushing.value = true
    if (await post('push', { target, head })) success.value = t('pushed', { target })
    pushing.value = false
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
  changed:
    stage: 操作に失敗しました
    commit: ステージされたファイルが変わったため、コミットしていません。確認してもう一度実行してください
    push: コミットかプッシュ先が変わったため、プッシュしていません。確認してもう一度実行してください
    discard: ファイルの状態が変わったため、破棄していません。確認してもう一度実行してください
  discard: 破棄
  discarded: '{path} の変更を破棄しました'
  discardTitle: 変更を破棄しますか？
  discardToCommit: 最後のコミットの内容に戻します。
  discardToStaged: ステージ済みの内容に戻します。ステージした変更は残ります。
  discardWarning: 破棄した変更は元に戻せません。
  push: プッシュ
  pushed: '{target} にプッシュしました'
  pushTitle: '{target} にプッシュしますか？'
  pushNew: リモートに新しいブランチを作ります。
  pushCount: '{count} 件のコミットを送ります。'
  pushBehind: 'リモートに、まだ取り込んでいないコミットが {count} 件あります。拒否される見込みです。'
  cancel: キャンセル
  failed: 操作に失敗しました
en:
  loadFailed: Could not load the Git status
  noRepository: Not a Git repository
  message: Commit message
  hint: Ctrl+Enter to commit
  nothingStaged: Select files to commit
  commit: Commit
  committed: Committed
  changed:
    stage: The operation failed
    commit: Not committed, because the staged files have changed. Check them and try again
    push: Not pushed, because the commit or the target has changed. Check them and try again
    discard: Not discarded, because the state of the file has changed. Check it and try again
  discard: Discard
  discarded: 'Discarded the changes in {path}'
  discardTitle: Discard changes?
  discardToCommit: This restores the content of the last commit.
  discardToStaged: This restores the staged content. The staged changes stay.
  discardWarning: Discarded changes cannot be recovered.
  push: Push
  pushed: 'Pushed to {target}'
  pushTitle: 'Push to {target}?'
  pushNew: This creates a new branch on the remote.
  pushCount: 'Commits to send: {count}'
  pushBehind: 'The remote has commits that are not here yet ({count}), so it will likely reject the push.'
  cancel: Cancel
  failed: The operation failed
</i18n>
