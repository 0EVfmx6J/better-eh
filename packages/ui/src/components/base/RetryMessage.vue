<script setup lang="ts">
import { t } from "../../i18n";
import Button from "./Button.vue";
import Message from "./Message.vue";

defineProps<{
  /**
   * 本次失败的说明。
   */
  text: string;
  /**
   * 特定操作的重试文案。
   */
  label?: string;
  /**
   * 重试进行中，阻止重复提交。
   */
  loading?: boolean;
  /**
   * 其他请求仍在进行时锁定按钮。
   */
  disabled?: boolean;
}>();
const emit = defineEmits<{
  /**
   * 重试上一次请求。
   */
  retry: [];
}>();
</script>

<template>
  <Message as="div" type="error">
    <span>{{ text }}</span>
    <Button
      appearance="compact"
      :loading="loading"
      :disabled="disabled"
      @click="emit('retry')"
      :text="label ?? t('common.action.retry')"
    />
  </Message>
</template>
