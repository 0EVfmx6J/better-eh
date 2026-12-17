<script setup lang="ts">
const checked = defineModel<boolean>();
</script>

<template>
  <input v-model="checked" class="settings-switch" type="checkbox" role="switch" />
</template>
