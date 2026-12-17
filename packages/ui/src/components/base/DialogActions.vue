<script setup lang="ts">
import { t } from "../../i18n";
import Button from "./Button.vue";

defineProps<{
  /**
   * 当前操作的确认按钮文案。
   */
  confirm: string;
  /**
   * 危险操作将初始焦点放在取消按钮上。
   */
  danger?: boolean;
  /**
   * 处理中同时锁定确认与取消。
   */
  busy?: boolean;
  /**
   * 输入未通过校验时只锁定确认。
   */
  disabled?: boolean;
  /**
   * 表单使用浏览器原生提交和校验。
   */
  submit?: boolean;
}>();
const emit = defineEmits<{
  /**
   * 关闭对话框。
   */
  cancel: [];
  /**
   * 确认当前操作。
   */
  confirm: [];
}>();
</script>

<template>
  <div class="flex flex-wrap justify-end gap-2">
    <Button :autofocus="danger" :disabled="busy" @click="emit('cancel')" :text="t('common.action.cancel')" />
    <Button
      :type="submit ? 'submit' : 'button'"
      :variant="danger ? 'danger' : 'primary'"
      :disabled="disabled || busy"
      @click="emit('confirm')"
      :text="confirm"
    />
  </div>
</template>
