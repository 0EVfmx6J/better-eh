<script setup lang="ts">
import { Cloud, HardDrive } from "@lucide/vue";
import { computed } from "vue";
import { t } from "../i18n";
import ViewSwitch from "./ViewSwitch.vue";

const remote = defineModel<boolean>({ required: true });
const sources = computed(() => [
  { value: false, label: t("cache.source.local"), icon: HardDrive, size: 15 },
  { value: true, label: t("cache.source.server"), icon: Cloud, size: 15 },
]);
</script>

<template>
  <ViewSwitch v-model="remote" :options="sources" :aria-label="t('cache.source.label')" class="thumbnail-sources" />
</template>
