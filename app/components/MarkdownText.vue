<template>
  <!-- eslint-disable-next-line vue/no-v-html -- renderMarkdown escapes HTML -->
  <div class="markdown text-body-large text-high-emphasis text-break" v-html="html" />
</template>

<script setup lang="ts">
  // The rendered HTML uses the classes of these components, which are not loaded for it automatically.
  import 'vuetify/lib/components/VCode/VCode.css'
  import 'vuetify/lib/components/VDivider/VDivider.css'
  import 'vuetify/lib/components/VTable/VTable.css'

  const props = defineProps<{ text: string }>()

  const html = computed(() => renderMarkdown(props.text))
</script>

<style scoped>
/* The CSS reset removes list markers, and Vuetify has no classes for them. */
.markdown :deep(ul) {
  list-style: disc;
}

.markdown :deep(ol) {
  list-style: decimal;
}

.markdown > :deep(:first-child) {
  margin-block-start: 0 !important;
}

.markdown > :deep(:last-child) {
  margin-block-end: 0 !important;
}
</style>
