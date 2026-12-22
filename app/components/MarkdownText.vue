<template>
  <!-- eslint-disable-next-line vue/no-v-html -- renderMarkdown escapes HTML -->
  <div class="markdown" v-html="html" />
</template>

<script setup lang="ts">
  const props = defineProps<{ text: string }>()

  const html = computed(() => renderMarkdown(props.text))
</script>

<style scoped>
.markdown {
  --line: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
  --shade: rgba(var(--v-theme-on-surface), 0.08);

  color: rgb(var(--v-theme-on-surface));
  font-size: 0.9375rem;
  line-height: 1.75;
  max-width: 52rem;
  overflow-wrap: anywhere;
}

.markdown :deep(:is(p, ul, ol, pre, blockquote, hr, .table)) {
  margin-block: 0.75em;
}

.markdown :deep(:is(h1, h2, h3, h4, h5, h6)) {
  font-size: 1em;
  font-weight: 700;
  line-height: 1.4;
  margin-block: 1.5em 0.5em;
}

.markdown :deep(h1) {
  font-size: 1.3em;
}

.markdown :deep(h2) {
  font-size: 1.2em;
}

.markdown :deep(h3) {
  font-size: 1.1em;
}

.markdown > :deep(:first-child) {
  margin-block-start: 0;
}

.markdown > :deep(:last-child) {
  margin-block-end: 0;
}

.markdown :deep(:is(ul, ol)) {
  padding-inline-start: 1.5em;
}

.markdown :deep(ul) {
  list-style: disc;
}

.markdown :deep(ol) {
  list-style: decimal;
}

.markdown :deep(li) {
  margin-block: 0.25em;
}

.markdown :deep(li > :is(p, ul, ol)) {
  margin-block: 0.25em;
}

.markdown :deep(strong) {
  font-weight: 700;
}

.markdown :deep(a[href]) {
  color: rgb(var(--v-theme-info));
  text-decoration: underline;
}

.markdown :deep(a:not([href])) {
  text-decoration: underline dotted;
}

.markdown :deep(code) {
  background: var(--shade);
  border-radius: 4px;
  font-size: 0.875em;
  padding: 0.15em 0.35em;
}

.markdown :deep(pre) {
  background: var(--shade);
  border-radius: 6px;
  line-height: 1.5;
  overflow-x: auto;
  padding: 0.75em 1em;
}

.markdown :deep(pre code) {
  background: none;
  overflow-wrap: normal;
  padding: 0;
  white-space: pre;
}

.markdown :deep(blockquote) {
  border-inline-start: 3px solid rgba(var(--v-border-color), 0.3);
  opacity: 0.8;
  padding-inline-start: 1em;
}

.markdown :deep(hr) {
  border: 0;
  border-block-start: var(--line);
}

.markdown :deep(.table) {
  overflow-x: auto;
}

.markdown :deep(table) {
  border-collapse: collapse;
  line-height: 1.5;
}

.markdown :deep(:is(th, td)) {
  border: var(--line);
  min-width: 6em;
  padding: 0.4em 0.75em;
  text-align: start;
  vertical-align: top;
}

.markdown :deep(th) {
  background: var(--shade);
  font-weight: 700;
}
</style>
