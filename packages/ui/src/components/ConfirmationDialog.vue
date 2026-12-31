<script setup lang="ts">
import { useId } from "vue";
import Dialog from "./base/Dialog.vue";
import DialogActions from "./base/DialogActions.vue";
import Message from "./base/Message.vue";

withDefaults(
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
     * 清除内容时突出危险操作，一般确认使用主按钮。
     */
    danger?: boolean;
    /**
     * 相关操作进行中，界面暂时阻止重复触发。
     */
    busy?: boolean;
    /**
     * 最近失败的原因，用来给用户显示重试提示。
     */
    error?: string;
  }>(),
  { danger: true },
);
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
      <DialogActions
        class="confirmation-actions mt-[18px]"
        :danger="danger"
        :busy="busy"
        :confirm="confirmLabel"
        @cancel="emit('cancel')"
        @confirm="emit('confirm')"
      />
    </div>
  </Dialog>
</template>
