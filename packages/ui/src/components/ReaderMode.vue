<script setup lang="ts">
import { Columns2, GalleryVertical, RectangleVertical } from "@lucide/vue";
import { computed } from "vue";
import { usePreferencesStore } from "../stores/preferences";
import Select from "./base/Select.vue";
import ViewSwitch from "./ViewSwitch.vue";

defineProps<{
  /**
   * 窄屏阅读工具栏使用紧凑选择框。
   */
  compact?: boolean;
}>();
const prefs = usePreferencesStore();
const modes = [
  { value: "scroll", label: "连续", icon: GalleryVertical, size: 17 },
  { value: "single", label: "单页", icon: RectangleVertical, size: 17 },
  { value: "spread", label: "双页", icon: Columns2, size: 17 },
];
const availableModes = computed(() =>
  prefs.desktopNavigation ? modes : modes.filter((mode) => mode.value !== "spread"),
);
</script>

<template>
  <Select v-if="compact" aria-label="阅读模式" v-model="prefs.readerMode">
    <option v-for="mode in availableModes" :key="mode.value" :value="mode.value">{{ mode.label }}</option>
  </Select>
  <ViewSwitch v-else v-model="prefs.readerMode" :options="availableModes" aria-label="阅读模式" class="reader-mode" />
</template>
