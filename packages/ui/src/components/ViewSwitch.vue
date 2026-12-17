<script setup lang="ts" generic="Value extends string | boolean">
import type { Component } from "vue";
import Button from "./base/Button.vue";

defineProps<{
  /**
   * 互斥选项按显示顺序排列。
   */
  options: readonly {
    /**
     * 选中后写入的布局或来源。
     */
    value: Value;
    /**
     * 选项的可访问名称。
     */
    label: string;
    /**
     * 选项图标。
     */
    icon: Component;
    /**
     * 图标的像素尺寸。
     */
    size: number;
  }[];
  /**
   * 紧凑布局只显示图标。
   */
  compact?: boolean;
}>();
const selected = defineModel<Value>({ required: true });
</script>

<template>
  <div class="view-switch flex" role="group">
    <Button
      v-for="option in options"
      :key="option.label"
      :appearance="compact ? 'icon' : 'plain'"
      :label="compact ? option.label : undefined"
      :icon="option.icon"
      :icon-size="option.size"
      :aria-pressed="selected === option.value"
      @click="selected = option.value"
      :text="compact ? undefined : option.label"
    />
  </div>
</template>
