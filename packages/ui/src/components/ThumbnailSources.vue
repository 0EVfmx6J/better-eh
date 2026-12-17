<script setup lang="ts">
import { Cloud, HardDrive } from "@lucide/vue";
import ViewSwitch from "./ViewSwitch.vue";

const remote = defineModel<boolean>({ required: true });
const sources = [
  { value: false, label: "本机", icon: HardDrive, size: 15 },
  { value: true, label: "服务器", icon: Cloud, size: 15 },
];
</script>

<template>
  <ViewSwitch v-model="remote" :options="sources" aria-label="逐页缓存来源" class="thumbnail-sources" />
</template>
