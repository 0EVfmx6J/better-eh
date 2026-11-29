<script setup lang="ts">
import { Ellipsis } from "@lucide/vue";

defineProps<{
  /**
   * 界面显示的标题。
   */
  title: string;
  /**
   * 弹出式操作面板当前是否展开。
   */
  expanded: boolean;
  /**
   * 相关操作进行中，界面暂时阻止重复触发。
   */
  busy: boolean;
}>();
</script>

<template>
  <button
    class="card-more"
    type="button"
    :aria-label="'画廊操作：' + title"
    aria-haspopup="dialog"
    :aria-expanded="expanded"
    :aria-disabled="busy"
  >
    <Ellipsis :size="20" aria-hidden="true" />
  </button>
</template>
