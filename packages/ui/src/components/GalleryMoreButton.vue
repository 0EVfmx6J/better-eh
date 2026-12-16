<script setup lang="ts">
import { Ellipsis } from "@lucide/vue";
import Button from "./base/Button.vue";

defineProps<{
  /**
   * 界面显示的标题。
   */
  title: string;
  /**
   * 弹出式操作面板当前是否展开。
   */
  expanded: boolean;
}>();
</script>

<template>
  <Button
    appearance="plain"
    :icon="Ellipsis"
    :icon-size="20"
    class="card-more"
    :label="'画廊操作：' + title"
    aria-haspopup="dialog"
    :aria-expanded="expanded"
  />
</template>
