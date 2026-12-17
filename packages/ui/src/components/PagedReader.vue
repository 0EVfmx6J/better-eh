<script setup lang="ts">
import { computed, watch, useTemplateRef } from "vue";
import { usePageContent } from "../composables/usePageContent";
import { usePageGestures } from "../composables/usePageGestures";
import { usePreferencesStore } from "../stores/preferences";
import type { ReaderHistoryAnchor } from "../utils/types/reader-frames";
import Button from "./base/Button.vue";
import ReaderFrameImage from "./ReaderFrameImage.vue";

const { props } = usePageContent();
const prefs = usePreferencesStore();
const {
  readerFrames,
  visibleFrames,
  pageRatio,
  activeFramePosition,
  turnByDirection,
  turn,
  toggleReaderChrome,
  visibility,
} = props.readerUi;
const surface = useTemplateRef("surface");
const range = computed(() => visibleFrames.value.map((frame) => frame.href).join(" "));
const rightPage = computed(() => visibleFrames.value.at(prefs.readerRtl ? 0 : -1));
const spreadRatio = computed(() => {
  const [first, second] = visibleFrames.value;
  return first && second ? pageRatio(first) + pageRatio(second) : undefined;
});
const gestures = usePageGestures(surface, turnByDirection, turn, toggleReaderChrome);
const { transform, reset, zoom } = gestures;
const rendered = computed(() => {
  const frames = visibleFrames.value;
  if (
    visibility.value !== "visible" ||
    !props.active ||
    (props.navigation.pending.value && !props.navigation.seekingReader.value)
  ) {
    return frames;
  }
  const position = activeFramePosition.value;
  const neighbors = readerFrames.value
    .slice(Math.max(0, position - 2), position + 4)
    .filter((frame) => !frames.includes(frame));
  return [...frames, ...neighbors];
});
watch(range, () => {
  reset();
  if (surface.value) {
    surface.value.scrollTop = 0;
  }
});
function captureHistoryAnchor(chapter: number, index: number): ReaderHistoryAnchor | undefined {
  const frame = readerFrames.value[activeFramePosition.value];
  if (frame) {
    return { chapter, index, href: frame.href, atStart: index === 1, imageSizes: new Map(props.readerUi.sizes) };
  }
}
async function scrollToPage(chapter: number, index: number, signal: AbortSignal) {
  return !signal.aborted && readerFrames.value.some((item) => item.chapter === chapter && item.index === index);
}
async function restoreHistoryAnchor(anchor: ReaderHistoryAnchor, signal: AbortSignal) {
  for (const [key, value] of anchor.imageSizes) {
    props.readerUi.sizes.set(key, value);
  }
  return scrollToPage(anchor.chapter, anchor.index, signal);
}
defineExpose({ scrollToPage, captureHistoryAnchor, restoreHistoryAnchor });
</script>

<template>
  <section
    class="paged-reader"
    ref="surface"
    aria-label="翻页阅读"
    :class="{
      'reader-wide-image': prefs.readerFit === 'width' && visibleFrames.length === 1 && zoom === 1,
      'with-controls': props.readerUi.chromeVisible.value,
    }"
    @pointerdown="gestures.start"
    @pointermove="gestures.move"
    @pointerup="gestures.end"
    @pointercancel="gestures.cancel"
    @click.stop
    @wheel="gestures.wheel"
  >
    <div
      class="paged-sheet"
      :class="{ paired: visibleFrames.length === 2 }"
      :style="{
        transform: zoom > 1 ? transform : undefined,
        flexDirection: prefs.readerRtl ? 'row-reverse' : 'row',
        '--spread-ratio': spreadRatio,
      }"
    >
      <article
        v-for="frame in rendered"
        :key="frame.href"
        v-show="visibleFrames.includes(frame)"
        class="paged-page"
        :class="{ 'right-page': frame === rightPage }"
        :style="{ '--page-ratio': pageRatio(frame) }"
        :data-reader-index="frame.index"
        :data-reader-chapter="frame.chapter"
        :data-reader-href="frame.href"
      >
        <ReaderFrameImage :frame="frame" :preload="!visibleFrames.includes(frame)" />
      </article>
    </div>
    <Button v-if="zoom > 1" appearance="compact" class="fixed right-4 bottom-24" text="还原大小" @click="reset" />
  </section>
</template>
