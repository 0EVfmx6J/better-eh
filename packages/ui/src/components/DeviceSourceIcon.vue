<script setup lang="ts">
import { Monitor, Smartphone } from "@lucide/vue";
import { computed } from "vue";
import type { SyncDevice } from "@better-eh/core";
import { t } from "../i18n";

const props = defineProps<{
  /**
   * 产生该条同步记录的设备类型。
   */
  device: SyncDevice;
}>();
const label = computed(() => (props.device === "desktop" ? t("common.device.desktop") : t("common.device.mobile")));
</script>

<template>
  <span :title="label" :aria-label="label" :data-source-device="device" role="img">
    <component :is="device === 'desktop' ? Monitor : Smartphone" :size="16" aria-hidden="true" />
  </span>
</template>
