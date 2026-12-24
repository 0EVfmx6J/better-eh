<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import { useCachedImage } from "../composables/useCachedImage";
import { usePageContent } from "../composables/usePageContent";
import { t } from "../i18n";
import type { ChapterFrame } from "../utils/types/reader-frames";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import LoadingSpinner from "./LoadingSpinner.vue";
import ThumbnailTile from "./ThumbnailTile.vue";

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  /**
   * 当前正文帧及其所属章节。
   */
  frame: ChapterFrame;
  /**
   * 连续阅读按与当前页的距离设置优先级。
   */
  priority?: number;
  /**
   * 翻页时预读隐藏的相邻页，只加载正文。
   */
  preload?: boolean;
}>();
const emit = defineEmits<{
  /**
   * 通知连续阅读布局用正文的实际尺寸修正占位。
   */
  load: [event: Event];
}>();
const { props: page } = usePageContent();
const { navigation, readerUi } = page;
const { brokenImages, retryingImages, imageRetryErrors, retryImage, loadOriginalImage } = readerUi;
const broken = computed(() => brokenImages.has(props.frame.href));
const { source, unavailable, showPreview, load, loaded, failed } = useCachedImage();
const ready = shallowRef(false);
const priority = () => props.priority ?? (props.preload ? 2 : 0);
/**
 * 主动重载相同地址时重新请求，加载成功清除 recovering 标记时复用已显示图片。
 */
const retryVersion = shallowRef(0);
watch(
  () => props.frame.recovering,
  (recovering) => {
    if (recovering) {
      retryVersion.value++;
    }
  },
  { flush: "sync" },
);
watch(
  [
    () => props.frame.href,
    () => props.frame.image,
    () => props.frame.originalHref,
    // 直接监听 shallowRef 会强制触发整个监听器，预读追加帧时也会清空已显示的图片。
    () => retryVersion.value,
    () => page.loadReaderImage,
    broken,
  ],
  () => {
    ready.value = false;
    if (broken.value) {
      return load();
    }
    const { frame } = props;
    const loadImage = page.loadReaderImage;
    return load(frame.image, loadImage && ((signal, onOrigin) => loadImage(frame, signal, onOrigin, priority)));
  },
  { immediate: true },
);

const waiting = computed(() => !ready.value && !props.preload && page.active);
const canPreview = computed(
  () =>
    waiting.value &&
    readerUi.visibility.value === "visible" &&
    !readerUi.readerProgressDragging.value &&
    !navigation.pending.value &&
    !navigation.restoringReader.value,
);
const delayed = shallowRef(false);
const previewPending = shallowRef(false);
const preview = computed(() => {
  if (canPreview.value && (showPreview.value || delayed.value)) {
    return readerUi.thumbnails.previews.get(props.frame.chapter)?.get(props.frame.index);
  }
  return undefined;
});
watch(
  [canPreview, () => props.frame.chapter, () => props.frame.index, navigation.readerRevision],
  ([active, chapter, index], _, cleanup) => {
    delayed.value = false;
    previewPending.value = false;
    if (!active) {
      return;
    }
    // 快速命中本地缓存时跳过预览，等待同步缓存和回源时都能显示缩略图。
    let cancel: (() => void) | undefined;
    const timer = setTimeout(() => {
      delayed.value = true;
      cancel = readerUi.thumbnails.request(chapter, index, () => {
        previewPending.value = false;
      });
      previewPending.value = Boolean(cancel);
    }, 120);
    cleanup(() => {
      clearTimeout(timer);
      cancel?.();
    });
  },
  { immediate: true },
);

function imageLoaded(event: Event): void {
  const image = event.currentTarget;
  if (!(image instanceof HTMLImageElement) || !image.naturalWidth || !image.naturalHeight) {
    return;
  }
  ready.value = true;
  loaded();
  emit("load", event);
  readerUi.rememberImage(props.frame, { width: image.naturalWidth, height: image.naturalHeight });
}

function imageFailed(): void {
  failed();
  if (unavailable.value) {
    readerUi.markBroken(props.frame);
  }
}
</script>

<template>
  <ThumbnailTile
    v-if="preview || (previewPending && !broken)"
    :thumb="preview"
    class="reader-frame-preview pointer-events-none opacity-70"
    fill
    aria-hidden="true"
  />
  <img
    v-if="source && !broken"
    :key="retryVersion"
    v-bind="$attrs"
    class="reader-page-image"
    :class="{ invisible: !ready }"
    :src="source"
    :alt="t('common.page.number', { page: frame.index })"
    loading="eager"
    decoding="async"
    draggable="false"
    @load="imageLoaded"
    @error="imageFailed"
  />
  <div
    v-if="waiting && broken && !retryingImages.has(frame.href)"
    class="frame-error relative top-4 mx-2 min-w-0 self-start rounded-ui border border-line bg-surface p-3 text-center text-muted"
  >
    <Message type="error" :text="imageRetryErrors.get(frame.href) ?? t('reader.image.error')" />
    <div class="mt-2 flex flex-wrap justify-center gap-2">
      <Button appearance="compact" :text="t('reader.image.retry')" @click="retryImage(frame)" />
      <Button
        v-if="frame.originalHref"
        appearance="compact"
        :text="t('reader.image.original')"
        @click="loadOriginalImage(frame)"
      />
      <Button
        v-if="page.nativeLink"
        appearance="compact"
        :text="t('navigation.header.openOriginal')"
        :href="page.nativeLink(frame.href)"
      />
    </div>
  </div>
  <Message
    v-else-if="waiting"
    as="div"
    class="frame-loading pointer-events-none absolute top-2.5 right-2.5 grid size-8 place-items-center rounded-full bg-surface text-ink shadow-sm"
  >
    <LoadingSpinner :size="20" aria-hidden="true" />
    <span class="sr-only">{{ t("reader.image.loadingPage", { page: frame.index }) }}</span>
  </Message>
  <span
    v-if="!preload"
    aria-hidden="true"
    class="reader-page-label pointer-events-none absolute right-2.5 bottom-2.5 rounded-md bg-[#101010d9] px-[7px] py-[3px] text-[11px] text-white tabular-nums"
    >{{ frame.index }}</span
  >
</template>
