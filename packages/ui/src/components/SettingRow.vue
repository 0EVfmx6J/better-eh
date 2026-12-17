<script setup lang="ts">
import type { Component } from "vue";
import Switch from "./base/Switch.vue";

defineProps<{
  /**
   * 设置项名称。
   */
  label: string;
  /**
   * 同步范围等设置的前置图标。
   */
  icon?: Component;
  /**
   * 保存期间锁定开关。
   */
  disabled?: boolean;
}>();
const checked = defineModel<boolean>({ required: true });
</script>

<template>
  <label>
    <component v-if="icon" :is="icon" :size="17" aria-hidden="true" />
    <span>{{ label }}</span>
    <Switch v-model="checked" :disabled="disabled" />
  </label>
</template>
