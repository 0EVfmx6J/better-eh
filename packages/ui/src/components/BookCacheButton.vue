<script setup lang="ts">
import { CloudUpload } from "@lucide/vue";
import { computed } from "vue";
import type { ReadingGallery } from "@better-eh/core";
import { t } from "../i18n";
import { useBookCacheStore } from "../stores/book-cache";
import { bookAction } from "../utils/book-cache-action";
import { serverCounts } from "../utils/book-cache-status";
import { bookPercent } from "../utils/book-percent";
import Button from "./base/Button.vue";

const props = defineProps<{
  /**
   * 目标画廊。
   */
  gallery: ReadingGallery;
  /**
   * 当前按钮所在的操作区域。
   */
  placement: "card" | "sheet" | "detail" | "task";
}>();
const cache = useBookCacheStore();
const task = computed(() => cache.lookup(props.gallery.href));
const remote = computed(() => {
  const current = task.value;
  return Boolean(
    cache.serverScope && (current?.progress?.complete || (current?.status === "saving" && current.server)),
  );
});
const action = computed(() => bookAction(task.value, remote.value));
const card = computed(() => props.placement === "card");
</script>

<template>
  <Button
    v-if="cache.available"
    :appearance="card || placement === 'sheet' ? 'plain' : 'action'"
    class="book-cache-button"
    :class="{
      'card-hover-action': card,
      'card-action-sheet-button': placement === 'sheet',
    }"
    :data-status="task?.status"
    :label="card ? t('catalog.card.actionFor', { action: action.label, title: gallery.title }) : undefined"
    :disabled="(task?.status === 'complete' && !remote) || cache.removing === task?.gallery.href"
    :title="task?.error"
    @click="cache.toggle(gallery)"
  >
    <span
      v-if="card && task && (task.status === 'saving' || task.status === 'partial')"
      class="grid justify-items-center text-[12px] font-semibold tabular-nums"
    >
      <CloudUpload v-if="remote" :size="15" aria-hidden="true" />
      <span v-if="remote && !serverCounts(task.server)">{{ t("cache.progress.check") }}</span>
      <span v-else>{{ bookPercent(task, remote ? cache.serverScope : undefined) }}%</span>
    </span>
    <component :is="action.icon" v-else :size="card ? 18 : 17" aria-hidden="true" />
    <span :class="{ 'card-hover-action-label': card }">{{ action.label }}</span>
  </Button>
</template>
