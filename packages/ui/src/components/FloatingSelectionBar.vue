<script setup lang="ts">
import { X } from "@lucide/vue";
import { useEventListener } from "@vueuse/core";
import { inject, useTemplateRef, watch, watchEffect } from "vue";
import { t } from "../i18n";
import { galleryViewportKey } from "../utils/gallery-scroll";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  /**
   * 进入多选时显示，退出时播放离场动画。
   */
  open: boolean;
  /**
   * 选页表单支持在页码输入框按回车提交。
   */
  as?: "div" | "form";
  /**
   * 列表多选的计数和全选状态，手动输入页码时不显示。
   */
  selection?: {
    /**
     * 已本地化的选中数量。
     */
    summary: string;
    /**
     * 当前列表是否已全选。
     */
    allSelected: boolean;
    /**
     * 当前列表没有可选项时禁用全选。
     */
    empty: boolean;
  };
  /**
   * 当前多选操作的关闭按钮名称。
   */
  exitLabel: string;
  /**
   * 批量操作提交期间禁止退出。
   */
  busy?: boolean;
}>();
const emit = defineEmits<{
  /**
   * 取消当前选择并把焦点交回入口。
   */
  exit: [];
  /**
   * 全选或取消全选当前列表中的项目。
   */
  toggleAll: [];
}>();
const viewport = inject(galleryViewportKey)?.viewport;
const exit = useTemplateRef("exit");
watch(exit, (button) => button?.focus({ preventScroll: true }), { flush: "post" });

// 软键盘只缩小可视视口时，悬浮栏、末行留白和回顶按钮共用同一份遮挡高度。
watchEffect((cleanup) => {
  const visual = window.visualViewport;
  const root = viewport?.value?.parentElement;
  if (!props.open || props.as !== "form" || !visual || !root) {
    return;
  }
  const fitKeyboard = () => {
    const inset = visual.scale <= 1.01 ? Math.max(0, window.innerHeight - visual.height - visual.offsetTop) : 0;
    root.style.setProperty("--selection-keyboard", `${inset}px`);
  };
  fitKeyboard();
  const stop = useEventListener(visual, ["resize", "scroll"], fitKeyboard);
  cleanup(() => {
    stop();
    root.style.removeProperty("--selection-keyboard");
  });
});
</script>

<template>
  <!-- 挂在滚动视口内，避免正文的下拉回弹变换改变悬浮条的定位基准。 -->
  <Teleport v-if="viewport" :to="viewport">
    <Transition name="gallery-selection">
      <component
        v-if="open"
        :is="as ?? 'div'"
        v-bind="$attrs"
        class="gallery-selection-bar"
        :aria-busy="busy"
        @keydown.esc.prevent="!busy && emit('exit')"
      >
        <template v-if="selection">
          <Message as="span" class="selection-summary" aria-atomic="true">
            <span class="selection-covers" aria-hidden="true"><slot name="preview" /></span>
            <span class="selection-count">{{ selection.summary }}</span>
          </Message>
          <Button
            appearance="plain"
            class="selection-all"
            :text="selection.allSelected ? t('common.selection.none') : t('common.selection.all')"
            :aria-pressed="selection.allSelected"
            :disabled="busy || selection.empty"
            @click="emit('toggleAll')"
          />
        </template>
        <slot />
        <Button
          ref="exit"
          appearance="icon"
          class="selection-exit"
          :icon="X"
          :icon-size="19"
          :label="exitLabel"
          tooltip
          :disabled="busy"
          @click="emit('exit')"
        />
      </component>
    </Transition>
  </Teleport>
</template>
