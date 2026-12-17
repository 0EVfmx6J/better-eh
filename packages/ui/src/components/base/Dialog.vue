<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from "vue";

const props = withDefaults(
  defineProps<{
    /**
     * 常驻面板通过 v-model:open 切换，按需挂载的对话框默认打开。
     */
    open?: boolean;
    /**
     * 浮动菜单可使用非模态对话框，保留外部滚动和点击。
     */
    modal?: boolean;
    /**
     * 允许点击遮罩关闭，移动端的全屏搜索仅使用返回和取消。
     */
    closeOnBackdrop?: boolean;
    /**
     * 提交期间禁止退出，避免丢失失败后的重试入口。
     */
    busy?: boolean;
    /**
     * 外部 Transition 移除节点前，保留顶层对话框及其遮罩以播放离场动画。
     */
    transition?: boolean;
  }>(),
  { open: true, modal: true, closeOnBackdrop: true, busy: undefined },
);
const emit = defineEmits<{
  /**
   * 将取消请求同步到常驻面板的可见状态。
   */
  "update:open": [open: boolean];
  /**
   * 通知按需挂载的调用方处理关闭操作。
   */
  dismiss: [];
  /**
   * 原生对话框进入可见状态后可测量内容。
   */
  opened: [];
  /**
   * 原生面板关闭后可以把焦点交回触发按钮。
   */
  closed: [];
}>();
const element = useTemplateRef("element");

function close() {
  if (element.value?.open) {
    element.value.close();
    emit("closed");
  }
}

function syncOpen() {
  const dialog = element.value;
  if (!dialog || dialog.open === props.open) {
    return;
  }
  if (!props.open) {
    close();
    return;
  }
  if (props.modal) {
    dialog.showModal();
  } else {
    dialog.show();
  }
  emit("opened");
}

function dismiss() {
  if (!props.busy) {
    emit("update:open", false);
    emit("dismiss");
  }
}

function escape(event: KeyboardEvent) {
  // 模态框由浏览器触发 cancel，浮层只拦截自身的 Escape。
  if (!props.modal) {
    event.stopPropagation();
    event.preventDefault();
    dismiss();
  }
}

onMounted(syncOpen);
watch(() => props.open, syncOpen, { flush: "post" });
onBeforeUnmount(() => {
  if (!props.transition) {
    close();
  }
});
defineExpose({ element, close });
</script>

<template>
  <dialog
    ref="element"
    :aria-busy="busy"
    @cancel.self.prevent="dismiss"
    @keydown.esc="escape"
    @click.self="modal && closeOnBackdrop && dismiss()"
    @touchmove.self.prevent
    @wheel.self.prevent
  >
    <slot />
  </dialog>
</template>
