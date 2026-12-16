<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import type { ReaderFrame, ReaderImageLoader, Thumbnail } from "@better-eh/core";
import type { ReaderVirtualizerProps } from "../composables/types/reader-virtualizer";
import { useReaderPreviews } from "../composables/useReaderPreviews";
import { useReaderVirtualizer } from "../composables/useReaderVirtualizer";
import { usePreferencesStore } from "../stores/preferences";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import LoadingSpinner from "./LoadingSpinner.vue";
import ReaderFrameImage from "./ReaderFrameImage.vue";
import ThumbnailTile from "./ThumbnailTile.vue";

const props = defineProps<
  ReaderVirtualizerProps & {
    /**
     * 界面显示的标题。
     */
    title?: string;
    /**
     * 相关操作进行中，界面暂时阻止重复触发。
     */
    busy: boolean;
    /**
     * 组件目前可见，可以加载或响应操作。
     */
    active: boolean;
    /**
     * 生成切到原站显示时要使用的地址。
     */
    nativeLink?: (href: string) => string;
    /**
     * 可选的正文图片缓存读取方法。
     */
    loadReaderImage?: ReaderImageLoader;
    /**
     * 按章节和页码加载图片预览所需的缩略图。
     */
    loadThumbnails: (chapter: number, index: number, signal: AbortSignal) => Promise<Thumbnail[]>;
    /**
     * 为每张重试失败的图片保留对应提示。
     */
    imageRetryErrors: ReadonlyMap<string, string>;
    /**
     * 当前正在重试的图片及其请求状态。
     */
    retryingImages: ReadonlyMap<string, unknown>;
  }
>();
const emit = defineEmits<{
  /**
   * 用户要求重新加载阅读器前面的内容。
   */
  retryPrevious: [];
  /**
   * 正文图片未能加载时报告出错的帧。
   */
  imageError: [frame: ReaderFrame];
  /**
   * 正文图片加载完成时报告对应帧和实际尺寸。
   */
  imageLoad: [
    frame: ReaderFrame,
    size: {
      /**
       * 宽度，单位为像素。
       */
      width: number;
      /**
       * 高度，单位为像素。
       */
      height: number;
    },
  ];
  /**
   * 用户要求重新加载当前出错的图片。
   */
  retryImage: [frame: ReaderFrame];
  /**
   * 用户要求读取该帧的原始分辨率版本。
   */
  loadOriginalImage: [frame: ReaderFrame];
  /**
   * 视口阅读位置改变时，通知上层更新章节和页码。
   */
  showPage: [chapter: number, index: number];
}>();
const preferences = usePreferencesStore();
const framesElement = useTemplateRef<HTMLElement>("framesElement");
const heightProbe = useTemplateRef<HTMLElement>("heightProbe");
const fitWidth = computed(() => preferences.readerFit === "width");
const {
  rendered,
  renderedBuffer,
  totalHeight,
  endSpace,
  focusedPage,
  recordImageSize,
  scrollToPage,
  captureHistoryAnchor,
  restoreHistoryAnchor,
} = useReaderVirtualizer(props, framesElement, heightProbe, fitWidth, (chapter, index) =>
  emit("showPage", chapter, index),
);
const previewFrames = computed(() => rendered.value.map(({ frame }) => frame));
const previewsActive = computed(() => props.active && props.trackPosition && !props.preloadPaused);
const { isLoaded, previewFor, markLoaded, markFailed } = useReaderPreviews(
  previewFrames,
  previewsActive,
  props.loadThumbnails,
);
const renderedPages = computed(() =>
  rendered.value.map((page) => {
    const { frame } = page;
    const broken = props.brokenImages.has(frame.href);
    const loading = props.retryingImages.has(frame.href) || (!broken && !isLoaded(frame));
    return { ...page, broken, loading, preview: previewFor(frame) };
  }),
);

function imageLoaded(
  frame: ReaderFrame & {
    /**
     * 章节在当前阅读队列中的索引，从零开始。
     */
    chapter: number;
  },
  position: number,
  event: Event,
): void {
  const image = event.currentTarget;
  if (!(image instanceof HTMLImageElement) || !image.naturalWidth || !image.naturalHeight) {
    return;
  }
  markLoaded(frame);
  recordImageSize(position, frame.image, event);
  emit("imageLoad", frame, { width: image.naturalWidth, height: image.naturalHeight });
}

defineExpose({ scrollToPage, captureHistoryAnchor, restoreHistoryAnchor });
</script>

<template>
  <h1 class="sr-only">{{ title }}</h1>
  <div
    class="reader-surface mx-auto block w-[min(100%,1000px)] overflow-visible bg-transparent"
    :class="{ 'fit-width': fitWidth }"
  >
    <Message as="div" v-if="loadPreviousFailure" class="reader-previous-error infinite-error">
      <span>{{ loadPreviousFailure }}</span>
      <Button appearance="compact" :disabled="busy" @click="emit('retryPrevious')" text="重试加载前一张" />
    </Message>
    <div
      ref="framesElement"
      class="reader-frames relative"
      :style="{ height: totalHeight + 'px' }"
      @focusout="focusedPage = undefined"
    >
      <span ref="heightProbe" class="reader-height-probe" aria-hidden="true" />
      <div
        v-for="{ key, top, height } in renderedBuffer"
        :key="key"
        class="reader-buffer absolute inset-x-0 top-0"
        :style="{ transform: 'translateY(' + top + 'px)', height: height + 'px' }"
        aria-hidden="true"
      >
        <LoadingSpinner :size="24" />
      </div>
      <article
        v-for="{ frame, position, top, width, height, pageHeight, preview, broken, loading } in renderedPages"
        :key="frame.href"
        class="reader-frame absolute inset-x-0 top-0"
        :style="{
          transform: 'translateY(' + top + 'px)',
          height: pageHeight + 'px',
        }"
        :data-index="position"
        :data-reader-href="frame.href"
        :data-scroll-item="frame.href"
        :data-reader-chapter="frame.chapter"
        :data-reader-index="frame.index"
        @focusin="focusedPage = frame.href"
      >
        <ReaderFrameImage
          v-if="!broken"
          :key="frame.image"
          class="reader-page-image relative"
          :frame="frame"
          :load-image="loadReaderImage"
          :width="width"
          :height="height"
          :style="
            width && height
              ? { '--reader-image-width': width + 'px', '--reader-image-ratio': width / height }
              : undefined
          "
          :alt="'第 ' + frame.index + ' 页'"
          loading="eager"
          decoding="async"
          draggable="false"
          @load="imageLoaded(frame, position, $event)"
          @error="
            () => {
              markFailed(frame);
              emit('imageError', frame);
            }
          "
        >
          <template #preview>
            <ThumbnailTile
              v-if="preview"
              :thumb="preview"
              class="reader-frame-preview pointer-events-none absolute inset-0 opacity-70"
              fill
              aria-hidden="true"
            />
          </template>
        </ReaderFrameImage>
        <ThumbnailTile
          v-else-if="preview"
          :thumb="preview"
          class="reader-frame-preview pointer-events-none absolute inset-0 opacity-70"
          fill
          aria-hidden="true"
        />
        <div v-if="broken && !loading" class="empty frame-error relative mx-4 mt-4 self-start">
          <Message :text="imageRetryErrors.get(frame.href) ?? '图片加载失败。'" />
          <div class="flex flex-wrap gap-x-2">
            <Button appearance="compact" @click="emit('retryImage', frame)" text="重试图片" />
            <Button
              appearance="compact"
              v-if="frame.originalHref"
              @click="emit('loadOriginalImage', frame)"
              text="加载原图"
            />
            <Button appearance="compact" v-if="nativeLink" :href="nativeLink(frame.href)" text="打开原站" />
          </div>
        </div>
        <Message
          as="div"
          v-if="active && loading"
          class="pointer-events-none absolute top-2.5 right-2.5 grid size-8 place-items-center rounded-full bg-surface text-ink shadow-sm"
        >
          <LoadingSpinner :size="20" aria-hidden="true" />
          <span class="sr-only">正在加载第 {{ frame.index }} 页图片</span>
        </Message>
        <span
          class="reader-page-label absolute right-2.5 bottom-2.5 rounded-md bg-[#101010d9] px-[7px] py-[3px] text-[11px] text-white tabular-nums"
          >{{ frame.index }}</span
        >
      </article>
    </div>
    <div v-if="endSpace" :style="{ height: endSpace + 'px' }" aria-hidden="true" />
  </div>
</template>
