<script setup lang="ts">
import { onMounted, useTemplateRef } from "vue";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import type { FrameNotice } from "./types/native-frame";

const props = defineProps<{
  /**
   * 原站无法嵌入时可直接打开的地址。
   */
  notice: FrameNotice;
  /**
   * 关闭后触发按钮已离开页面时，改为聚焦当前视口。
   */
  viewport: HTMLElement | null;
}>();
const emit = defineEmits<{
  /**
   * 通知挂载入口清除原站提示。
   */
  dismiss: [];
}>();
const dismiss = useTemplateRef("dismiss");
onMounted(() => dismiss.value?.focus({ preventScroll: true }));

function close() {
  const { trigger } = props.notice;
  emit("dismiss");
  const focus = trigger.getClientRects().length ? trigger : props.viewport;
  focus?.focus({ preventScroll: true });
}
</script>

<template>
  <Message as="div" class="native-frame-notice">
    <Button
      ref="dismiss"
      appearance="plain"
      class="notice-dismiss"
      label="关闭原站提示"
      tooltip
      @click="close"
      text="×"
    />
    <span>原站页面无法在这里载入。 <a :href="notice.href" target="_blank" rel="noopener">在新标签页打开原站</a></span>
  </Message>
</template>
