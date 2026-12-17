<script setup lang="ts">
import { Check } from "@lucide/vue";

defineProps<{
  /**
   * 纯文字反馈，含操作时可用插槽。
   */
  text?: string;
  /**
   * 内联文本、带边框的提示区或底部短消息。
   */
  variant?: "inline" | "notice" | "toast";
  /**
   * 错误即时播报，普通提示和成功信息等待屏幕阅读器空闲。
   */
  type?: "info" | "success" | "error";
  /**
   * 适配表单、行内状态和可容纳操作区的块级容器。
   */
  as?: "p" | "span" | "div" | "section";
}>();
</script>

<template>
  <component
    :is="as ?? (variant === 'toast' ? 'div' : 'p')"
    :role="type === 'error' ? 'alert' : 'status'"
    :class="{ notice: variant === 'notice', 'message-toast': variant === 'toast' }"
  >
    <template v-if="variant === 'toast'">
      <p>
        <Check v-if="type === 'success'" :size="18" aria-hidden="true" />
        <slot>{{ text }}</slot>
      </p>
      <slot name="action" />
    </template>
    <slot v-else>{{ text }}</slot>
  </component>
</template>
