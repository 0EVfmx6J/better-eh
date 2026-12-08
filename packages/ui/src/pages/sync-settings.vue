<script setup lang="ts">
import SyncSettingsPage from "../components/SyncSettingsPage.vue";
import { usePageContent } from "../composables/usePageContent";

const { props } = usePageContent();
</script>

<template>
  <SyncSettingsPage :settings="props.syncSettings" />
</template>
