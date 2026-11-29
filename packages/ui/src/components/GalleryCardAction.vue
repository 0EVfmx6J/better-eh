<script setup lang="ts">
import { Bookmark, Trash2 } from "@lucide/vue";

withDefaults(
  defineProps<{
    /**
     * 显示给用户的文字。
     */
    label: string;
    /**
     * 界面显示的标题。
     */
    title: string;
    /**
     * 相关操作进行中，界面暂时阻止重复触发。
     */
    busy: boolean;
    /**
     * 此操作可能移除数据，应使用危险操作样式。
     */
    destructive?: boolean;
    /**
     * 当前操作所表示的选中状态。
     */
    pressed?: boolean;
  }>(),
  {
    pressed: undefined,
  },
);
</script>

<template>
  <button
    class="card-hover-action"
    :class="{ 'action-button-danger-subtle': destructive }"
    type="button"
    :aria-label="label + '：' + title"
    :aria-pressed="pressed"
    :aria-haspopup="destructive ? 'dialog' : undefined"
    :aria-disabled="pressed !== undefined ? busy : undefined"
    :disabled="pressed === undefined && busy"
  >
    <Trash2 v-if="destructive" :size="18" aria-hidden="true" />
    <Bookmark v-else :size="18" aria-hidden="true" />
    <span class="card-hover-action-label" aria-hidden="true"><slot>{{ label }}</slot></span>
  </button>
</template>
