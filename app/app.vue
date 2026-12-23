<template>
  <v-app>
    <v-app-bar density="compact" :title="t('title')">
      <template #prepend>
        <v-app-bar-nav-icon :aria-label="t('toggleList')" @click="listOpen = !listOpen" />
      </template>

      <template #append>
        <UsageSummary />
        <AgentStatusSummary v-if="data" :agents="data.agents" />

        <v-btn
          :aria-label="t('toggleTheme')"
          icon="mdi-theme-light-dark"
          @click="$vuetify.theme.cycle()"
        />
      </template>
    </v-app-bar>

    <!-- Before the page, so that it spans the window below the list and the sessions. -->
    <AgentBar
      v-if="data?.agents.length"
      :agents="data.agents"
      :open-keys="openKeys"
      :selected-key="selectedKey"
      @select="select"
      @toggle-all="toggleAll"
    />

    <v-main scrollable>
      <nuxt-page />
    </v-main>
  </v-app>
</template>

<script setup lang="ts">
  const listOpen = useAgentListOpen()
  const { data } = provideAgents()
  const { selectedKey, openKeys, select, toggleAll } = usePanes()

  const { t } = useI18n({ useScope: 'local' })
</script>

<i18n lang="yaml">
ja:
  title: Agents Dashboard
  toggleTheme: テーマを切り替え
  toggleList: 一覧の表示を切り替え
en:
  title: Agents Dashboard
  toggleTheme: Toggle theme
  toggleList: Toggle agent list
</i18n>
