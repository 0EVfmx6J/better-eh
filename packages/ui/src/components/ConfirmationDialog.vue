<script setup lang="ts">
import { onBeforeUnmount, onMounted, useId, useTemplateRef } from "vue";
import ActionButton from "./ActionButton.vue";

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
const dialog = useTemplateRef("dialog");
const id = useId();

onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => dialog.value?.close());
</script>

<template>
  <dialog
    ref="dialog"
    class="confirmation-dialog"
    role="alertdialog"
    :aria-busy="busy"
    :aria-labelledby="id + '-title'"
    :aria-describedby="id + '-message'"
    @cancel.prevent="!busy && emit('cancel')"
    @click.self="!busy && emit('cancel')"
    @touchmove.self.prevent
    @wheel.self.prevent
  >
    <div class="confirmation-content p-5 wrap-anywhere">
      <h2 :id="id + '-title'">{{ title }}</h2>
      <p :id="id + '-message'">{{ message }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <div class="confirmation-actions mt-[18px] flex flex-wrap justify-end gap-2">
        <ActionButton autofocus :disabled="busy" @click="emit('cancel')">取消</ActionButton>
        <ActionButton variant="danger" :disabled="busy" @click="emit('confirm')">{{ confirmLabel }}</ActionButton>
      </div>
    </div>
  </dialog>
</template>
