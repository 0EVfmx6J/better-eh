<script setup lang="ts">
import { useId } from "vue";
import { t } from "../i18n";
import Button from "./base/Button.vue";
import Dialog from "./base/Dialog.vue";
import Message from "./base/Message.vue";

defineProps<{
  /**
   * 界面显示的标题。
   */
  title: string;
  /**
   * 操作失败或需要确认时显示的详细说明。
   */
  message: string;
  /**
   * 确认操作按钮上显示的短文案。
   */
  confirmLabel: string;
  /**
   * 相关操作进行中，界面暂时阻止重复触发。
   */
  busy: boolean;
  /**
   * 最近失败的原因，用来给用户显示重试提示。
   */
  error: string;
}>();
const emit = defineEmits<{
  /**
   * 用户确认操作后通知上层提交。
   */
  confirm: [];
  /**
   * 用户放弃这次操作时通知上层。
   */
  cancel: [];
}>();
const id = useId();
</script>

<template>
  <Dialog
    class="confirmation-dialog"
    role="alertdialog"
    :busy="busy"
    :aria-labelledby="id + '-title'"
    :aria-describedby="id + '-message'"
    @dismiss="emit('cancel')"
  >
    <div class="confirmation-content p-5 wrap-anywhere">
      <h2 :id="id + '-title'">{{ title }}</h2>
      <p :id="id + '-message'">{{ message }}</p>
      <Message type="error" v-if="error" :text="error" />
      <div class="confirmation-actions mt-[18px] flex flex-wrap justify-end gap-2">
        <Button autofocus :disabled="busy" @click="emit('cancel')" :text="t('common.action.cancel')" />
        <Button variant="danger" :disabled="busy" @click="emit('confirm')" :text="confirmLabel" />
      </div>
    </div>
  </Dialog>
</template>
