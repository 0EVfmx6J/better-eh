<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import type { ReaderVirtualizerProps } from "../composables/types/reader-virtualizer";
import { useReaderVirtualizer } from "../composables/useReaderVirtualizer";
import { t } from "../i18n";
import { usePreferencesStore } from "../stores/preferences";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import LoadingSpinner from "./LoadingSpinner.vue";
import ReaderFrameImage from "./ReaderFrameImage.vue";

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
     * 当前阅读帧在列表的位置。
     */
    activePosition: number;
  }
>();
const emit = defineEmits<{
  /**
   * 用户要求重新加载阅读器前面的内容。
   */
  retryPrevious: [];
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
      <Button
        appearance="compact"
        :disabled="busy"
        @click="emit('retryPrevious')"
        :text="t('reader.image.retryPrevious')"
      />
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
        v-for="{ frame, position, top, width, height, pageHeight } in rendered"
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
          :frame="frame"
          :priority="position === activePosition ? 0 : Math.abs(position - activePosition) === 1 ? 2 : 3"
          :width="width"
          :height="height"
          :style="
            width && height
              ? { '--reader-image-width': width + 'px', '--reader-image-ratio': width / height }
              : undefined
          "
          @load="recordImageSize(position, frame.image, $event)"
        />
      </article>
    </div>
    <div v-if="endSpace" :style="{ height: endSpace + 'px' }" aria-hidden="true" />
  </div>
</template>
