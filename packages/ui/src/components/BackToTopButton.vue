<script setup lang="ts">
import { ArrowUp } from "@lucide/vue";

defineOptions({ inheritAttrs: false });
withDefaults(
  defineProps<{
    /**
     * 当前控件是否显示。
     */
    visible: boolean;
    /**
     * 显示给用户的文字。
     */
    label?: string;
    /**
     * 界面显示的标题。
     */
    title?: string;
    /**
     * 当前查询是否忽略了站点的默认过滤。
     */
    disabled?: boolean;
  }>(),
  {
    label: "回到顶部",
  },
);
</script>

<template>
  <Transition name="back-to-top">
    <button
      v-if="visible"
      v-bind="$attrs"
      class="icon-button back-to-top"
      type="button"
      :aria-label="label"
      :title="title ?? label"
      :disabled="disabled"
    >
      <ArrowUp :size="21" aria-hidden="true" />
    </button>
  </Transition>
</template>
