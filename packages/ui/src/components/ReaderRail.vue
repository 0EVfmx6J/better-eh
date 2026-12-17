<script setup lang="ts">
import { useElementSize, useScroll } from "@vueuse/core";
import { computed, watch, shallowRef, useTemplateRef } from "vue";
import type { ReadingGallery, Thumbnail } from "@better-eh/core";
import { useBookCacheInspection } from "../composables/useBookCacheInspection";
import { useThumbnailBatch } from "../composables/useThumbnailBatch";
import { useThumbnailCache } from "../composables/useThumbnailCache";
import { useBookCacheStore } from "../stores/book-cache";
import { usePreferencesStore } from "../stores/preferences";
import Button from "./base/Button.vue";
import ThumbnailSources from "./ThumbnailSources.vue";
import ThumbnailTile from "./ThumbnailTile.vue";

const props = defineProps<{
  /**
   * 章节对应的画廊。
   */
  gallery: ReadingGallery;
  /**
   * 当前章节索引。
   */
  chapter: number;
  /**
   * 实际阅读页码。
   */
  index: number;
  /**
   * 阅读器内的图片状态，独立于持久化进度。
   */
  imageStatus: (index: number) => string | undefined;
  /**
   * 按需解析目标缩略图批次。
   */
  read: (chapter: number, index: number, signal: AbortSignal) => Promise<Thumbnail[]>;
}>();
const emit = defineEmits<{
  /**
   * 选择新的逻辑页码。
   */
  seek: [index: number];
}>();
const prefs = usePreferencesStore();
const cache = useBookCacheStore();
const strip = useTemplateRef("strip");
const { width } = useElementSize(strip);
const { x } = useScroll(strip);
const cell = 80;
/**
 * 底层滚动坐标始终从左侧起算，虚拟窗口以实际页码取图和跳转。
 */
function pageAt(position: number) {
  const page = Math.min(props.gallery.pages, Math.max(1, position));
  return prefs.readerRtl ? props.gallery.pages + 1 - page : page;
}
const center = computed(() => pageAt(Math.floor((x.value + width.value / 2) / cell) + 1));
const pages = computed(() => {
  const start = Math.max(1, center.value - 6);
  const count = Math.max(0, Math.min(props.gallery.pages, center.value + 6) - start + 1);
  return Array.from({ length: count }, (_, i) => start + (prefs.readerRtl ? count - 1 - i : i));
});
const { previews, load, cancel } = useThumbnailBatch(props.read);
const thumbs = computed(() => previews.get(props.chapter));
/**
 * 批次变化时再读取持久化清单，避免横向滑动每跨过一格就重查 IndexedDB。
 */
const available = computed(() =>
  Array.from(thumbs.value?.values() ?? []).filter((item): item is Thumbnail => Boolean(item)),
);
const failed = shallowRef(false);
function onWheel(event: WheelEvent) {
  if (!strip.value || event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) {
    return;
  }
  event.preventDefault();
  strip.value.scrollLeft += prefs.readerRtl ? -event.deltaY : event.deltaY;
}
const { pageState, remote, task } = useThumbnailCache(() => ({
  href: props.gallery.href,
  thumbnails: available.value,
}));
const serverPanel = useTemplateRef("serverPanel");
const inspection = useBookCacheInspection(serverPanel, task);
function pageData(index: number) {
  return prefs.options.cacheStatus ? pageState(index) : undefined;
}
const items = computed(() =>
  pages.value.map((index) => ({
    index,
    status: props.imageStatus(index),
    thumb: thumbs.value?.get(index),
    ...pageData(index),
  })),
);
watch(
  [strip, width, () => props.index, () => prefs.readerRtl, () => props.gallery.pages],
  ([node, size, index]) => {
    if (node && size) {
      node.scrollLeft = (pageAt(index) - 0.5) * cell - size / 2;
      x.value = node.scrollLeft;
    }
  },
  { flush: "post", immediate: true },
);
function fetchMissing() {
  if (!width.value) {
    return;
  }
  const target = [...pages.value]
    .sort((a, b) => Math.abs(a - center.value) - Math.abs(b - center.value))
    .find((page) => !thumbs.value?.has(page));
  if (target) {
    void load(props.chapter, target, (success) => {
      failed.value = !success;
      if (success) {
        fetchMissing();
      }
    });
  }
}
watch(
  [center, width],
  (_, __, cleanup) => {
    failed.value = false;
    const timer = setTimeout(fetchMissing, 95);
    cleanup(() => {
      clearTimeout(timer);
      cancel();
    });
  },
  { immediate: true },
);
</script>

<template>
  <div class="rail">
    <div
      v-if="cache.serverScope && prefs.options.cacheStatus"
      class="flex items-center justify-between gap-[6px] pb-[8px]"
    >
      <ThumbnailSources v-model="remote" />
      <div v-if="remote" ref="serverPanel">
        <Button
          appearance="compact"
          :loading="inspection.pending.value"
          @click="inspection.refresh"
          :text="inspection.refreshError.value ? '重试校验' : '刷新'"
        />
      </div>
    </div>
    <div
      ref="strip"
      @wheel="onWheel"
      class="rail-window relative overflow-x-auto overscroll-contain"
      aria-label="阅读页缩略图"
    >
      <div
        class="rail-pages"
        :style="{
          width: gallery.pages * cell + 'px',
          paddingLeft: (pageAt(pages[0] ?? 1) - 1) * cell + 'px',
          '--cell': cell + 'px',
        }"
      >
        <div v-for="item in items" :key="item.index" class="rail-item">
          <Button
            appearance="plain"
            class="rail-image"
            :aria-current="index === item.index ? 'page' : undefined"
            :title="item.status"
            :aria-description="item.status"
            :label="'跳到第 ' + item.index + ' 页'"
            @click="emit('seek', item.index)"
          >
            <ThumbnailTile v-if="item.thumb" :thumb="item.thumb" /><span
              v-else
              class="grid aspect-[4/5] place-items-center rounded bg-panel text-muted"
              >{{ thumbs?.has(item.index) ? "暂无" : "…" }}</span
            >
            <span class="flex min-h-[24px] items-center justify-center gap-[5px] tabular-nums"
              ><span v-if="item.status" class="rail-dot" :data-image="item.status" aria-hidden="true"></span
              >{{ item.index }}</span
            >
          </Button>
          <Button
            v-if="item.state"
            appearance="plain"
            class="min-h-[36px] w-full rounded-[7px] text-[14px]"
            :disabled="!item.actionable"
            :label="'第 ' + item.index + ' 页，' + item.state.description"
            :data-state="item.state.status"
            @click="cache.savePages(gallery, [item.index])"
            :text="item.state.status === 'failed' ? '失败重试' : item.state.label"
          />
        </div>
      </div>
    </div>
    <Button v-if="failed" appearance="compact" text="重试缩略图" @click="fetchMissing" />
  </div>
</template>
