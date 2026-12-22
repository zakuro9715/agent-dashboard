<template>
  <v-app>
    <v-app-bar density="compact" :title="t('title')">
      <template #append>
        <v-btn
          :aria-label="t('toggleTheme')"
          icon="mdi-theme-light-dark"
          @click="$vuetify.theme.cycle()"
        />

        <v-btn
          :aria-label="t('toggleList')"
          icon="mdi-format-list-bulleted"
          @click="listOpen = !listOpen"
        />
      </template>
    </v-app-bar>

    <v-main>
      <nuxt-page />
    </v-main>
  </v-app>
</template>

<script setup lang="ts">
  const listOpen = useAgentListOpen()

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
