<script setup lang="ts">
import { Check, X } from "@lucide/vue";
import { t } from "../../i18n";
import Button from "./Button.vue";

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
const emit = defineEmits<{
  /**
   * 用户主动关闭悬浮提示。
   */
  dismiss: [];
}>();
</script>

<template>
  <component
    :is="as ?? (variant === 'toast' ? 'div' : 'p')"
    :role="type === 'error' ? 'alert' : 'status'"
    :class="{ notice: variant === 'notice', 'message-toast': variant === 'toast' }"
  >
    <template v-if="variant === 'toast'">
      <p class="min-w-0 flex-1 wrap-anywhere">
        <Check v-if="type === 'success'" class="shrink-0" :size="18" aria-hidden="true" />
        <slot>{{ text }}</slot>
      </p>
      <slot name="action" />
      <Button
        appearance="plain"
        class="notice-dismiss"
        :icon="X"
        :icon-size="18"
        :label="t('common.action.close')"
        tooltip
        @click="emit('dismiss')"
      />
    </template>
    <slot v-else>{{ text }}</slot>
  </component>
</template>
