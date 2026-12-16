<script setup lang="ts">
import { onClickOutside, useEventListener, useResizeObserver } from "@vueuse/core";
import { computed, onMounted, toRef, useTemplateRef } from "vue";
import Button from "./base/Button.vue";
import Dialog from "./base/Dialog.vue";

const props = defineProps<{
  /**
   * 恢复位置时要对齐的画廊卡片或阅读页。
   */
  anchor: HTMLElement;
  /**
   * 显示给用户的文字。
   */
  label: string;
  /**
   * 指向这条记录对应的站内地址。
   */
  href: string;
  /**
   * 这个标签是否已经在当前搜索条件里。
   */
  inSearch: boolean;
}>();
const emit = defineEmits<{
  /**
   * 用户要求切换当前控件对应的状态。
   */
  toggle: [];
  /**
   * 根据输入生成站点的搜索结果地址。
   */
  search: [event: MouseEvent];
  /**
   * 关闭当前提示或弹层，可指定是否恢复焦点。
   */
  dismiss: [restoreFocus: boolean];
}>();
const dialog = useTemplateRef("dialog");
const panel = computed(() => dialog.value?.element);
const toggleButton = useTemplateRef("toggleButton");

function place(): boolean {
  const popup = panel.value;
  if (!popup) {
    return false;
  }
  const anchor = props.anchor.getBoundingClientRect();
  const header = props.anchor.closest(".eh-app")?.querySelector(".masthead");
  const { width, height } = popup.getBoundingClientRect();
  const gutter = 12;
  const gap = 8;
  const topEdge = Math.max(gutter, header?.getBoundingClientRect().bottom ?? 0);
  const bottomEdge = window.innerHeight - gutter;
  if (!props.anchor.isConnected || anchor.bottom <= topEdge || anchor.top >= bottomEdge) {
    emit("dismiss", false);
    return false;
  }
  const below = anchor.bottom + gap;
  const above = anchor.top - gap - height;
  const top = below + height <= bottomEdge ? below : above;
  popup.style.left = Math.max(gutter, Math.min(anchor.left, window.innerWidth - width - gutter)) + "px";
  popup.style.top = Math.max(topEdge, Math.min(top, bottomEdge - height)) + "px";
  return true;
}

function onFocusout(event: FocusEvent): void {
  if (event.relatedTarget instanceof Node && !panel.value?.contains(event.relatedTarget)) {
    emit("dismiss", false);
  }
}

onMounted(() => {
  if (place()) {
    toggleButton.value?.focus({ preventScroll: true });
  }
});
onClickOutside(panel, () => emit("dismiss", false), { ignore: [toRef(props, "anchor")] });
useEventListener(() => props.anchor.closest(".eh-app"), "scroll", place, { passive: true });
useEventListener(window, "resize", place);
useResizeObserver(panel, place);
</script>

<template>
  <Dialog
    id="gallery-tag-search"
    ref="dialog"
    class="tag-search-popover"
    :modal="false"
    aria-labelledby="gallery-tag-search-label"
    @dismiss="emit('dismiss', true)"
    @focusout="onFocusout"
  >
    <p id="gallery-tag-search-label">{{ label }}</p>
    <div class="tag-search-popover-actions flex flex-wrap gap-2" @mousedown.prevent>
      <Button
        ref="toggleButton"
        :class="{ 'tag-search-add': !inSearch }"
        :variant="inSearch ? 'danger-subtle' : 'secondary'"
        @click="emit('toggle')"
        :text="inSearch ? '从搜索框移除' : '添加到搜索框'"
      />
      <Button variant="primary" :href="href" @click="emit('search', $event)" text="直接搜索" />
    </div>
  </Dialog>
</template>
