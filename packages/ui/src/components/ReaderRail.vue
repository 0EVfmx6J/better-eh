<script setup lang="ts">
import { computed, watch, shallowRef, useTemplateRef } from "vue";
import type { ReadingGallery, Thumbnail } from "@better-eh/core";
import { useBookCacheInspection } from "../composables/useBookCacheInspection";
import type { useReaderPreviews } from "../composables/useReaderPreviews";
import { useReaderRail } from "../composables/useReaderRail";
import { useThumbnailCache } from "../composables/useThumbnailCache";
import { t } from "../i18n";
import { useBookCacheStore } from "../stores/book-cache";
import { usePreferencesStore } from "../stores/preferences";
import Button from "./base/Button.vue";
import ThumbnailSources from "./ThumbnailSources.vue";
import ThumbnailTile from "./ThumbnailTile.vue";

const imageLabels = {
  imageFailed: "reader.image.failed",
  imageLoaded: "reader.image.loaded",
  imagePending: "reader.image.pending",
  imageLoading: "reader.image.loading",
} as const;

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
  imageStatus: (index: number) => keyof typeof imageLabels | undefined;
  /**
   * 按需解析目标缩略图批次。
   */
  thumbnails: ReturnType<typeof useReaderPreviews>;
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
const {
  width,
  center,
  numbers: pages,
  trackStyle,
  onWheel,
} = useReaderRail(
  strip,
  () => props.index,
  () => props.gallery.pages,
  80,
);
let cancel: (() => void) | undefined;
const thumbs = computed(() => props.thumbnails.previews.get(props.chapter));
/**
 * 批次变化时再读取持久化清单，避免横向滑动每跨过一格就重查 IndexedDB。
 */
const available = computed(() =>
  Array.from(thumbs.value?.values() ?? []).filter((item): item is Thumbnail => Boolean(item)),
);
const failed = shallowRef(false);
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
function fetchMissing() {
  if (!width.value) {
    return;
  }
  const target = [...pages.value]
    .sort((a, b) => Math.abs(a - center.value) - Math.abs(b - center.value))
    .find((page) => !thumbs.value?.has(page));
  if (target) {
    failed.value = false;
    cancel = props.thumbnails.request(props.chapter, target, (success) => {
      failed.value = !success;
      if (success) {
        fetchMissing();
      }
    });
  }
}
watch(
  [center, width, () => props.chapter, props.thumbnails.readerRevision],
  (_, __, cleanup) => {
    failed.value = false;
    const timer = setTimeout(fetchMissing, 95);
    cleanup(() => {
      clearTimeout(timer);
      cancel?.();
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
          :text="inspection.refreshError.value ? t('cache.progress.retryCheck') : t('common.action.refresh')"
        />
      </div>
    </div>
    <div
      ref="strip"
      @wheel="onWheel"
      class="rail-window relative overflow-x-auto overscroll-contain"
      :aria-label="t('reader.thumbnails.title')"
    >
      <div class="rail-pages" :style="trackStyle">
        <div v-for="item in items" :key="item.index" class="rail-item">
          <Button
            appearance="plain"
            class="rail-image"
            :aria-current="index === item.index ? 'page' : undefined"
            :title="item.status && t(imageLabels[item.status])"
            :aria-description="item.status && t(imageLabels[item.status])"
            :label="t('reader.progress.goToPage', { page: item.index })"
            @click="emit('seek', item.index)"
          >
            <span
              v-if="!item.thumb && (failed || thumbs?.has(item.index))"
              class="grid aspect-[4/5] place-items-center rounded bg-panel text-muted"
              >{{ t("common.status.none") }}</span
            >
            <ThumbnailTile v-else :thumb="item.thumb" />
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
            :label="t('common.page.state', { page: item.index, state: item.state.description })"
            :data-state="item.state.status"
            @click="cache.savePages(gallery, [item.index])"
            :text="item.state.status === 'failed' ? t('cache.page.retryFailed') : item.state.label"
          />
        </div>
      </div>
    </div>
    <Button v-if="failed" appearance="compact" :text="t('reader.thumbnails.retry')" @click="fetchMissing" />
  </div>
</template>
