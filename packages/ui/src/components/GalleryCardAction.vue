<script setup lang="ts">
import { Bookmark, Trash2 } from "@lucide/vue";
import { t } from "../i18n";
import Button from "./base/Button.vue";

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
  <Button
    appearance="plain"
    :icon="destructive ? Trash2 : Bookmark"
    :icon-size="18"
    class="card-hover-action"
    :variant="destructive ? 'danger-subtle' : 'secondary'"
    :label="t('catalog.card.actionFor', { action: label, title })"
    :aria-pressed="pressed"
    :aria-haspopup="destructive ? 'dialog' : undefined"
    :aria-disabled="pressed !== undefined ? busy : undefined"
    :disabled="pressed === undefined && busy"
  >
    <span class="card-hover-action-label" aria-hidden="true"><slot>{{ label }}</slot></span>
  </Button>
</template>
