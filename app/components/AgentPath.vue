<template>
  <v-list-item-subtitle class="path text-no-wrap" :title="path">
    <bdi dir="ltr">{{ path }}</bdi>
  </v-list-item-subtitle>
</template>

<script setup lang="ts">
  defineProps<{ path: string }>()
</script>

<style scoped>
/* Keeps the end of a long path: right-to-left overflow puts the ellipsis at the start. Vuetify only cuts the end. */
.path {
  direction: rtl;
  display: block;
  text-align: left;
}
</style>
