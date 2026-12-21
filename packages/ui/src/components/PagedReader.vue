<script setup lang="ts">
import { useEventListener } from "@vueuse/core";
import { computed, nextTick, onScopeDispose, shallowRef, watch } from "vue";
import { usePageContent } from "../composables/usePageContent";
import { usePageGestures } from "../composables/usePageGestures";
import { t } from "../i18n";
import { usePreferencesStore } from "../stores/preferences";
import type { ChapterFrame, ReaderHistoryAnchor } from "../utils/types/reader-frames";
import Button from "./base/Button.vue";
import ReaderFrameImage from "./ReaderFrameImage.vue";

const { props } = usePageContent();
const prefs = usePreferencesStore();
const {
  readerFrames,
  visibleFrames,
  pageRatio,
  pairStart,
  reducedMotion,
  activeFramePosition,
  turnByDirection,
  turn,
  toggleReaderChrome,
  visibility,
} = props.readerUi;
const surface = shallowRef<HTMLElement | null>(null);
const gestures = usePageGestures(surface, turnByDirection, turn, toggleReaderChrome, () => {
  props.readerUi.playing.value = false;
});
const { transform, reset, zoom } = gestures;
const current = computed(() => sheetKey(visibleFrames.value[0]));
const leaving = shallowRef<ChapterFrame[]>();
const turnClip = shallowRef<string>();
const motionEnabled = computed(() => props.active && visibility.value === "visible" && !reducedMotion.value);
let animations: Animation[] = [];

function sheetKey(frame?: ChapterFrame) {
  return frame ? frame.chapter + ":" + (pairStart(frame.index) ?? frame.index) : "";
}

function bindSurface(element: unknown) {
  if (element instanceof HTMLElement && !element.inert) {
    surface.value = element;
  }
}

/**
 * 相邻页按实际翻页单元预读，翻到时复用已解码的图片。退出中的一组保留到动画结束。
 */
const sheets = computed(() => {
  const groups = new Map<string, ChapterFrame[]>();
  if (
    props.active &&
    visibility.value === "visible" &&
    (!props.navigation.pending.value || props.navigation.seekingReader.value)
  ) {
    const position = activeFramePosition.value;
    for (const frame of readerFrames.value.slice(Math.max(0, position - 2), position + 4)) {
      const key = sheetKey(frame);
      const group = groups.get(key) ?? [];
      group.push(frame);
      groups.set(key, group);
    }
  }
  if (leaving.value) {
    groups.set(sheetKey(leaving.value[0]), leaving.value);
  }
  groups.set(current.value, visibleFrames.value);
  return groups;
});

function stopTurn() {
  for (const animation of animations) {
    animation.onfinish = null;
    animation.cancel();
  }
  animations = [];
  turnClip.value = undefined;
  leaving.value = undefined;
}

/**
 * 以两组正文中较大的实际尺寸作为滑动窗口，避免把两侧或上下的留白一起推入画面。
 */
function slideDistance(previous: HTMLElement, incoming: HTMLElement) {
  const vertical = prefs.options.vertical;
  const size = vertical ? incoming.clientHeight : incoming.clientWidth;
  function extent(layer: HTMLElement) {
    if (layer.querySelector(".frame-loading, .frame-error")) {
      return size;
    }
    const images = layer.querySelectorAll<HTMLImageElement>(".reader-page-image");
    let length = 0;
    for (const image of images) {
      if (!image.naturalWidth || !image.naturalHeight) {
        return size;
      }
      const scale = Math.min(image.clientWidth / image.naturalWidth, image.clientHeight / image.naturalHeight);
      length = vertical ? Math.max(length, scale * image.naturalHeight) : length + scale * image.naturalWidth;
    }
    return length || size;
  }
  const inset = Math.floor((size - Math.max(extent(previous), extent(incoming))) / 2) - 1;
  if (inset <= 0) {
    return size;
  }
  turnClip.value = vertical ? "inset(" + inset + "px 0)" : "inset(0 " + inset + "px)";
  return size - inset * 2;
}

function slide(previous: HTMLElement, incoming: HTMLElement, direction: number) {
  const axis = prefs.options.vertical ? "Y" : "X";
  const offset = slideDistance(previous, incoming) * (prefs.readerRtl ? -direction : direction);
  const translate = (pixels: number) => "translate" + axis + "(" + pixels + "px)";
  const timing: KeyframeAnimationOptions = { duration: 200, fill: "both", easing: "cubic-bezier(.22,.68,.28,1)" };
  const exit = previous.animate({ transform: [translate(0), translate(-offset)] }, timing);
  const enter = incoming.animate({ transform: [translate(offset), translate(0)] }, timing);
  animations = [exit, enter];
  enter.onfinish = stopTurn;
}

watch(visibleFrames, async (frames, before) => {
  const first = frames[0];
  const previousFrame = before[0];
  if (!first || !previousFrame || sheetKey(first) === sheetKey(previousFrame)) {
    return;
  }
  const previous = surface.value;
  reset();
  const direction = Math.sign(first.chapter - previousFrame.chapter || first.index - previousFrame.index);
  const turning =
    props.navigation.seekingReader.value || (props.navigation.pending.value && first.chapter !== previousFrame.chapter);
  const animate = Boolean(turning && motionEnabled.value && previous);
  const reversing = animate && animations.length > 0 && sheetKey(leaving.value?.[0]) === current.value;
  if (!reversing) {
    stopTurn();
  }
  if (animate) {
    leaving.value = before;
  }
  await nextTick();
  const incoming = surface.value;
  if (!incoming || incoming === previous) {
    return;
  }
  if (!reversing) {
    incoming.scrollTop = 0;
  }
  if (!previous || leaving.value !== before) {
    return;
  }
  if (reversing) {
    // 动画中途往回翻时，从当前画面原路退回。
    for (const animation of animations) {
      animation.reverse();
    }
  } else {
    slide(previous, incoming, direction);
  }
});
watch(
  [
    motionEnabled,
    () => prefs.readerMode,
    () => prefs.options.cover,
    () => prefs.readerRtl,
    () => prefs.options.vertical,
    () => prefs.readerFit,
  ],
  stopTurn,
);
watch(
  [props.navigation.readerRevision, () => prefs.readerMode, () => prefs.options.cover],
  () => {
    gestures.cancel();
    reset();
    if (surface.value) {
      surface.value.scrollTop = 0;
    }
  },
  { flush: "post" },
);
useEventListener(window, "resize", stopTurn);
onScopeDispose(stopTurn);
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
  <div
    class="paged-stack"
    @pointerdown="gestures.start"
    @pointermove="gestures.move"
    @pointerup="gestures.end"
    @pointercancel="gestures.cancel"
    @click.stop
    @wheel="gestures.wheel"
  >
    <div class="absolute inset-0" :style="{ clipPath: turnClip }">
      <section
        v-for="[key, frames] in sheets"
        :key="key"
        :ref="bindSurface"
        v-show="key === current || frames === leaving"
        :inert="key !== current"
        class="paged-layer"
        :aria-label="t('reader.mode.paged')"
        :class="{
          'paged-reader': key === current,
          'reader-wide-image': prefs.readerFit === 'width' && frames.length === 1 && zoom === 1,
          'with-controls': props.readerUi.chromeVisible.value,
        }"
      >
        <div
          class="paged-sheet"
          :class="{ paired: frames.length === 2 }"
          :style="{
            transform: key === current && zoom > 1 ? transform : undefined,
            flexDirection: prefs.readerRtl ? 'row-reverse' : 'row',
            '--spread-ratio': frames.reduce((sum, frame) => sum + pageRatio(frame), 0),
          }"
        >
          <article
            v-for="frame in frames"
            :key="frame.href"
            class="paged-page"
            :class="{ 'right-page': frame === frames.at(prefs.readerRtl ? 0 : -1) }"
            :style="{ '--page-ratio': pageRatio(frame) }"
            :data-reader-index="frame.index"
            :data-reader-chapter="frame.chapter"
            :data-reader-href="frame.href"
          >
            <ReaderFrameImage :frame="frame" :preload="key !== current && frames !== leaving" />
          </article>
        </div>
        <Button
          v-if="key === current && zoom > 1"
          appearance="compact"
          class="fixed right-4 bottom-24"
          :text="t('reader.display.resetZoom')"
          @click="reset"
        />
      </section>
    </div>
  </div>
</template>
