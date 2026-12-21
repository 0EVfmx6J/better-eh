import { useDocumentVisibility, useEventListener } from "@vueuse/core";
import { computed, nextTick, shallowRef, watch, type Ref } from "vue";
import { t } from "../i18n";
import { useMessageStore } from "../stores/message";
import { usePreferencesStore } from "../stores/preferences";
import { isPrimaryClick, readerTapTolerance } from "../utils/is-primary-click";
import type { ChapterFrame } from "../utils/types/reader-frames";
import type { useNavigation } from "./useNavigation";
import type { useReaderImages } from "./useReaderImages";

type ReaderImages = Pick<ReturnType<typeof useReaderImages>, "readerFrames" | "sizes" | "activeFramePosition">;

function useSpread(
  { readerFrames: frames, sizes, activeFramePosition }: ReaderImages,
  navigation: ReturnType<typeof useNavigation>,
) {
  const prefs = usePreferencesStore();
  const { readerIndex } = navigation;
  const paged = computed(() => prefs.readerMode !== "scroll");
  const spread = computed(() => prefs.readerMode === "spread");
  function pageRatio(frame: ChapterFrame) {
    const { width, height } = sizes.get(frame.image) ?? frame;
    return width && height ? width / height : 0.67;
  }
  function pairStart(index: number) {
    if (!spread.value || (prefs.options.cover && index === 1)) {
      return;
    }
    return index - ((index - (prefs.options.cover ? 2 : 1)) % 2);
  }
  const visibleFrames = computed(() => {
    const position = activeFramePosition.value;
    const active = frames.value[position];
    if (!active) {
      return [];
    }
    const startIndex = pairStart(active.index);
    if (startIndex === undefined) {
      return [active];
    }
    // 同一章内按页码固定配对，图片解码后的尺寸只用于缩放。
    const start = position - (active.index - startIndex);
    const first = frames.value[start];
    const second = frames.value[start + 1];
    if (!first || !second || first.chapter !== second.chapter || second.index !== first.index + 1) {
      return [active];
    }
    return [first, second];
  });
  // 跨页显示到末页时，保存实际读到的末页，避免整本停在倒数第二页。
  watch(
    () => {
      const last = visibleFrames.value.at(1);
      return last && sizes.has(last.image) ? last : undefined;
    },
    (last) => {
      if (
        last &&
        last.index === navigation.activeReader.value?.total &&
        !navigation.restoringReader.value &&
        readerIndex.value !== last.index
      ) {
        navigation.showReaderFrame(last.chapter, last.index);
      }
    },
    { flush: "post" },
  );
  return { paged, spread, pageRatio, pairStart, visibleFrames };
}

/**
 * 管理翻页、自动阅读和当前逻辑页，阅读模式之间共享历史与进度。
 *
 * @param navigation 现有导航和阅读队列。
 * @param images 阅读帧、当前帧位置和已解码的图片尺寸。
 * @param viewport 滚动容器。
 * @param viewActive 增强界面的前后台状态。
 * @param clearPreview 取消未提交的进度条跳页。
 * @return 当前展示的页、播放及跳转操作。
 */
export function useReaderPlayback(
  navigation: ReturnType<typeof useNavigation>,
  images: ReaderImages,
  viewport: Readonly<Ref<HTMLElement | null>>,
  viewActive: Readonly<Ref<boolean>> | undefined,
  clearPreview: () => void,
) {
  const { readerIndex, readerChapter, activeReader, currentUrl, readingQueue, pending } = navigation;
  const { paged, spread, pageRatio, pairStart, visibleFrames } = useSpread(images, navigation);
  const preferences = usePreferencesStore();
  const messages = useMessageStore();
  const playing = shallowRef(false);
  const visibility = useDocumentVisibility();
  const active = computed(() =>
    Boolean(activeReader.value && viewActive?.value !== false && visibility.value === "visible"),
  );
  const paused = computed(() => !active.value || !!pending.value);
  // 从其他应用切回时再按当前页预读。
  watch(visibility, (state) => {
    if (state !== "visible" && activeReader.value) {
      navigation.cancelLoadMore();
    }
  });
  function seek(index: number) {
    clearPreview();
    if (
      !activeReader.value ||
      !Number.isSafeInteger(index) ||
      index < 1 ||
      (activeReader.value.total && index > activeReader.value.total)
    ) {
      return;
    }
    if (index !== readerIndex.value) {
      void navigation.navigate(currentUrl.value, "reader-seek", index);
    }
  }
  function turn(delta: number) {
    if (paused.value) {
      return;
    }
    const edge = delta > 0 ? visibleFrames.value.at(-1) : visibleFrames.value[0];
    const target = (edge?.index ?? readerIndex.value) + delta;
    const total = activeReader.value?.total ?? 0;
    if (target < 1 || (total && target > total)) {
      const chapter = readerChapter.value + delta;
      if (readingQueue.value?.[chapter]) {
        void navigation.openReaderChapter(chapter);
      } else {
        playing.value = false;
        messages.success(target < 1 ? t("reader.navigation.firstReached") : t("reader.navigation.lastReached"), {
          duration: 1400,
        });
      }
      return;
    }
    seek(target);
  }
  function turnByDirection(direction: number) {
    turn(preferences.readerRtl ? -direction : direction);
  }
  watch(paged, async (value, _, cleanup) => {
    if (!activeReader.value) {
      return;
    }
    const request = new AbortController();
    cleanup(() => request.abort());
    const index = readerIndex.value;
    const chapter = readerChapter.value;
    if (value) {
      viewport.value?.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    navigation.restoringReader.value = true;
    await nextTick();
    try {
      await navigation.readerPages.value?.scrollToPage(chapter, index, request.signal);
    } finally {
      navigation.restoringReader.value = false;
    }
  });
  watch(navigation.failure, (failure) => {
    if (failure) {
      playing.value = false;
    }
  });
  watch(activeReader, (reader) => {
    if (!reader) {
      playing.value = false;
    }
  });
  useAutoReading(playing, paused, paged, visibleFrames, viewport, () => turn(1));
  useScreenLock(active, viewport);
  return { paged, spread, pageRatio, pairStart, visibleFrames, playing, seek, turn, turnByDirection, visibility };
}

function useAutoReading(
  playing: Ref<boolean>,
  paused: Readonly<Ref<boolean>>,
  paged: Readonly<Ref<boolean>>,
  visible: Readonly<Ref<ChapterFrame[]>>,
  viewport: Readonly<Ref<HTMLElement | null>>,
  advance: () => void,
) {
  const prefs = usePreferencesStore();
  watch(
    // 预读会替换帧数组。只在实际显示的页或播放模式变化时重新计时。
    () => (playing.value && !paused.value ? [paged.value, ...visible.value.map((frame) => frame.href)].join(" ") : ""),
    (_, __, cleanup) => {
      if (!playing.value || paused.value) {
        return;
      }
      let previous = performance.now();
      let elapsed = 0;
      let distance = 0;
      function tick(now: number) {
        const dt = Math.min(100, now - previous);
        previous = now;
        const root = viewport.value;
        if (!root || root.querySelector("dialog[open]")) {
          return;
        }
        const ready =
          visible.value.length &&
          visible.value.every((frame) => {
            const image = root.querySelector<HTMLImageElement>(
              `[data-reader-index="${frame.index}"][data-reader-chapter="${frame.chapter}"] img.reader-page-image`,
            );
            return image?.complete && image.naturalWidth;
          });
        if (!ready) {
          return;
        }
        if (paged.value) {
          elapsed += dt;
          if (elapsed >= prefs.options.interval * 1000) {
            elapsed = 0;
            advance();
          }
        } else if (root.scrollHeight - root.clientHeight - root.scrollTop <= 1) {
          if (!root.querySelector(".reader-buffer")) {
            playing.value = false;
          }
        } else {
          distance += (dt * prefs.options.speed) / 1000;
          if (distance >= 1) {
            root.scrollTop += Math.floor(distance);
            distance %= 1;
          }
        }
      }
      let handle = 0;
      function step(now: number) {
        tick(now);
        handle = requestAnimationFrame(step);
      }
      handle = requestAnimationFrame(step);
      cleanup(() => cancelAnimationFrame(handle));
    },
    { immediate: true },
  );
  usePlaybackInput(playing, viewport);
}

/**
 * 窄屏轻点正文用于显隐菜单。拖动或浏览器接管原生滚动时才停止自动阅读。
 */
function usePlaybackInput(playing: Ref<boolean>, viewport: Readonly<Ref<HTMLElement | null>>) {
  const prefs = usePreferencesStore();
  const target = computed(() => (playing.value ? viewport.value : null));
  let press: PointerEvent | undefined;
  useEventListener(target, "pointerdown", (event: PointerEvent) => {
    press = undefined;
    if (!(event.target instanceof Element) || !event.target.closest(".reader-main")) {
      return;
    }
    if (
      prefs.desktopNavigation ||
      !event.isPrimary ||
      !isPrimaryClick(event) ||
      event.target.closest("button, a, input")
    ) {
      playing.value = false;
      return;
    }
    press = event;
  });
  useEventListener(target, ["pointermove", "pointerup", "pointercancel"], (event: PointerEvent) => {
    if (!press || press.pointerId !== event.pointerId) {
      return;
    }
    const movement = Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY);
    if (event.type === "pointercancel" || movement > readerTapTolerance) {
      playing.value = false;
      press = undefined;
    } else if (event.type === "pointerup" || (event.pointerType === "mouse" && !event.buttons)) {
      press = undefined;
    }
  });
}

function useScreenLock(active: Readonly<Ref<boolean>>, viewport: Readonly<Ref<HTMLElement | null>>) {
  const prefs = usePreferencesStore();
  const messages = useMessageStore();
  watch(
    () => active.value && prefs.options.wake,
    async (enabled, _, cleanup) => {
      if (!enabled) {
        return;
      }
      let released = false;
      let lock: WakeLockSentinel | undefined;
      cleanup(() => {
        released = true;
        void lock?.release();
      });
      try {
        lock = await navigator.wakeLock.request("screen");
        if (released) {
          await lock.release();
        }
      } catch {
        if (!released) {
          messages.error(t("reader.playback.wakeError"));
        }
      }
    },
    { immediate: true },
  );
  watch(active, (value) => {
    if (!value && document.fullscreenElement && viewport.value?.matches(":fullscreen")) {
      void document.exitFullscreen().catch(() => undefined);
    }
  });
}
