<script setup lang="ts">
import { Check, CircleAlert, Clock3, CloudCheck, CloudUpload, Ellipsis, Pause } from "@lucide/vue";
import { computed } from "vue";
import { useBookCacheStore } from "../stores/book-cache";
import { bookPercent } from "../utils/book-percent";
import Button from "./base/Button.vue";

const props = defineProps<{
  // 用于读取整本缓存进度的画廊地址。
  href: string;
  /**
   * 界面显示的标题。
   */
  title: string;
  /**
   * 弹出式操作面板当前是否展开。
   */
  expanded: boolean;
}>();
const cache = useBookCacheStore();
const task = computed(() => cache.lookup(props.href));
const icons = { complete: Check, failed: CircleAlert, paused: Pause, queued: Clock3 };
const icon = computed(() => {
  const current = task.value;
  if (!current || current.status === "partial") {
    return undefined;
  }
  if (current.status === "saving") {
    return current.progress?.complete && cache.serverScope ? CloudUpload : undefined;
  }
  return current.server?.phase === "verified" ? CloudCheck : icons[current.status];
});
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
  >
    <span v-if="task" class="card-cache-state">
      <component v-if="icon" :is="icon" :size="14" aria-hidden="true" />
      <span v-else class="text-[12px] font-semibold tabular-nums">{{ bookPercent(task) }}%</span>
    </span>
  </Button>
</template>
