<script setup lang="ts">
import { Columns2, GalleryVertical, RectangleVertical } from "@lucide/vue";
import { computed } from "vue";
import { t } from "../i18n";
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
const modes = computed(() => [
  { value: "scroll", label: t("reader.mode.scroll"), icon: GalleryVertical, size: 17 },
  { value: "single", label: t("reader.mode.single"), icon: RectangleVertical, size: 17 },
  { value: "spread", label: t("reader.mode.spread"), icon: Columns2, size: 17 },
]);
const availableModes = computed(() =>
  prefs.desktopNavigation ? modes.value : modes.value.filter((mode) => mode.value !== "spread"),
);
const current = computed(() => availableModes.value.find((mode) => mode.value === prefs.readerMode));
</script>

<template>
  <span v-if="compact" class="reader-mode-picker">
    <Select :aria-label="t('reader.mode.title')" v-model="prefs.readerMode">
      <option v-for="mode in availableModes" :key="mode.value" :value="mode.value">{{ mode.label }}</option>
    </Select>
    <component v-if="current" :is="current.icon" :size="17" aria-hidden="true" />
  </span>
  <ViewSwitch
    v-else
    v-model="prefs.readerMode"
    :options="availableModes"
    :aria-label="t('reader.mode.title')"
    class="reader-mode"
  />
</template>
