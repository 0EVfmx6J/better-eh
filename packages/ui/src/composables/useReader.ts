import { useScroll, useTimeoutFn } from "@vueuse/core";
import { computed, nextTick, onMounted, shallowRef, watch, type Ref } from "vue";
import { t } from "../i18n";
import { usePreferencesStore } from "../stores/preferences";
import { isPrimaryClick } from "../utils/is-primary-click";
import { readerPageFrames } from "../utils/reader-frames";
import { stopScrollMomentum } from "../utils/stop-scroll-momentum";
import type { useNavigation } from "./useNavigation";
import { useReaderImages } from "./useReaderImages";
import { useReaderPlayback } from "./useReaderPlayback";
import { useReaderPreviews } from "./useReaderPreviews";

interface ReaderOptions {
  /**
   * 承载 Better EH 内容的滚动根节点。
   */
  app: Readonly<Ref<HTMLElement | null>>;
  /**
   * 列出当前站点可以访问的导航入口。
   */
  navigation: ReturnType<typeof useNavigation>;
  /**
   * 是否按较宽窗口的规则显示桌面导航。
   */
  desktopNavigation: Readonly<Ref<boolean>>;
  /**
   * 是否应减少回弹、滚动或飞入动画。
   */
  reducedMotion: Readonly<Ref<boolean>>;
  /**
   * 用户脚本的增强界面当前是否在前台。
   */
  viewActive?: Readonly<Ref<boolean>>;
  /**
   * 将键盘焦点移回应用最合适的导航入口。
   */
  focusNavigation: () => void;
}

type Navigation = ReaderOptions["navigation"];

/**
 * 管理阅读菜单、页码预览以及拖动进度条后的跳页操作。
 */
function useReaderControls({ desktopNavigation, navigation }: ReaderOptions) {
  const {
    activeReader: reader,
    page,
    pending,
    failure,
    seekingReader,
    readerIndex,
    readerChapter,
    readingQueue,
    currentUrl,
    navigate,
    cancelReaderSeek,
    openReaderChapter,
  } = navigation;
  const readerChrome = shallowRef(false);
  const chaptersOpen = shallowRef(false);
  const readerProgressDragging = shallowRef(false);
  watch(
    readerProgressDragging,
    (dragging) => {
      if (dragging) {
        navigation.cancelLoadMore();
      }
    },
    { flush: "sync" },
  );
  const chromeVisible = computed(() => !reader.value || readerChrome.value);
  const readerPreview = shallowRef<number>();
  let readerSeekVersion = 0;
  const { start: scheduleReaderSeek, stop: stopReaderSeek } = useTimeoutFn(commitReaderSeek, 350, { immediate: false });
  const readerDisplayIndex = computed(() => readerPreview.value ?? readerIndex.value);
  const readerSeekFailure = computed(() =>
    failure.value?.mode === "reader-seek" || failure.value?.mode === "queue-chapter" ? failure.value : undefined,
  );

  function watchNavigation() {
    watch(currentUrl, () => {
      if (!seekingReader.value) {
        clearReaderPreview();
      }
    });
    watch(readingQueue, () => {
      chaptersOpen.value = false;
    });
    watch(
      () => page.value.kind,
      (kind) => {
        if (kind !== "reader") {
          readerChrome.value = false;
          clearReaderPreview();
        }
      },
      { immediate: true },
    );
  }

  function clearReaderPreview(): void {
    readerSeekVersion += 1;
    stopReaderSeek();
    readerPreview.value = undefined;
  }

  function previewReaderPage(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }
    readerSeekVersion += 1;
    readerPreview.value = event.target.valueAsNumber;
    if (readerSeekFailure.value) {
      failure.value = undefined;
    }
    cancelReaderSeek();
    if (!readerProgressDragging.value) {
      scheduleReaderSeek();
    }
  }

  async function commitReaderSeek(): Promise<void> {
    const index = readerPreview.value;
    const version = readerSeekVersion;
    if (reader.value && index && index !== readerIndex.value && !pending.value) {
      await navigate(currentUrl.value, "reader-seek", index);
    }
    // 跳页期间可以再次拖动，旧请求结束时不能清掉更新的预览。
    if (version === readerSeekVersion) {
      readerPreview.value = undefined;
    }
  }

  watch(readerProgressDragging, (dragging) => {
    if (dragging) {
      stopReaderSeek();
    } else if (readerPreview.value !== undefined) {
      void commitReaderSeek();
    }
  });

  function toggleReaderChrome(): void {
    readerChrome.value = !readerChrome.value;
    if (!readerChrome.value) {
      chaptersOpen.value = false;
    }
  }

  async function selectReaderChapter(chapter: number): Promise<boolean> {
    if (chapter === readerChapter.value) {
      return false;
    }
    clearReaderPreview();
    await openReaderChapter(chapter);
    return chapter === readerChapter.value;
  }

  function tapReader(event: MouseEvent): void {
    if (!reader.value || desktopNavigation.value || !isPrimaryClick(event) || event.defaultPrevented) {
      return;
    }
    if (event.target instanceof Element && !event.target.closest("a, button, input, [role='alert']")) {
      toggleReaderChrome();
    }
  }

  watchNavigation();
  return {
    readerChrome,
    chromeVisible,
    chaptersOpen,
    readerProgressDragging,
    readerPreview,
    readerDisplayIndex,
    readerSeekFailure,
    clearReaderPreview,
    previewReaderPage,
    toggleReaderChrome,
    selectReaderChapter,
    tapReader,
  };
}

function useReaderScroll(
  { app, navigation, reducedMotion, focusNavigation }: ReaderOptions,
  controls: ReturnType<typeof useReaderControls>,
) {
  const {
    activeReader: reader,
    pending,
    readerIndex,
    readerChapter,
    readingQueue,
    currentUrl,
    returnToReaderStart,
  } = navigation;
  const { chromeVisible, clearReaderPreview } = controls;
  const returningToTop = shallowRef(false);
  const { start: scheduleReturnToTopEnd } = useTimeoutFn(() => (returningToTop.value = false), 200, {
    immediate: false,
  });
  const { y: scrollY, isScrolling } = useScroll(app, {
    onScroll: () => {
      if (returningToTop.value) {
        scheduleReturnToTopEnd();
      }
    },
  });
  let stoppingScroll = false;

  const readerStartsLater = computed(() => (reader.value?.frames?.[0]?.index ?? reader.value?.index ?? 1) > 1);
  const showBackToTop = computed(
    () =>
      chromeVisible.value &&
      (readingQueue.value
        ? readerChapter.value > 0 || readerIndex.value > 1
        : scrollY.value > 1 || readerStartsLater.value),
  );
  const backToTopTitle = computed(() => {
    if (!reader.value) {
      return t("common.scroll.top");
    }
    if (!readingQueue.value) {
      return t("reader.navigation.firstPage");
    }
    return readerIndex.value === 1 ? t("reader.navigation.previousStart") : t("reader.navigation.chapterStart");
  });

  watch(currentUrl, () => (returningToTop.value = false));
  async function backToTop(): Promise<void> {
    const viewport = app.value;
    if (!viewport || pending.value || stoppingScroll) {
      return;
    }

    const url = currentUrl.value;
    const queue = readingQueue.value;
    const chapter = readerChapter.value;
    const index = readerIndex.value;
    if (queue) {
      clearReaderPreview();
    }

    if (isScrolling.value) {
      stoppingScroll = true;
      await stopScrollMomentum(viewport);
      stoppingScroll = false;
      if (
        app.value !== viewport ||
        pending.value ||
        (queue ? readingQueue.value !== queue : currentUrl.value !== url)
      ) {
        return;
      }
    }

    if (queue) {
      void returnToReaderStart(chapter, index);
      return;
    }
    focusNavigation();
    if (readerStartsLater.value) {
      void returnToReaderStart();
      return;
    }
    if (!reducedMotion.value) {
      returningToTop.value = true;
      scheduleReturnToTopEnd();
    }
    viewport.scrollTo({ top: 0, behavior: reducedMotion.value ? "instant" : "smooth" });
  }

  return { scrollY, showBackToTop, returningToTop, backToTopTitle, backToTop };
}

function useReaderBuffer({ navigation, viewActive }: ReaderOptions) {
  const images = createReaderImages(navigation, viewActive);
  return {
    ...images,
    thumbnails: useReaderPreviews(navigation),
    ...createReaderPreload(navigation, images.readerFrames),
  };
}

function createReaderImages(navigation: Navigation, viewActive: ReaderOptions["viewActive"]) {
  const { readerSections } = navigation;
  const frames = computed(() =>
    readerSections.value.flatMap(({ chapter, url, page }) =>
      readerPageFrames(page, url).map((frame) => ({ ...frame, chapter })),
    ),
  );

  return useReaderImages(frames, navigation, viewActive);
}

function createReaderPreload(
  navigation: Navigation,
  readerFrames: ReturnType<typeof createReaderImages>["readerFrames"],
) {
  const {
    readerChapter,
    readerIndex,
    readerSections,
    readingQueue,
    hasPrevious,
    hasMore,
    loadPreviousFailure,
    loadMoreFailure,
    canLoadNextPage,
  } = navigation;
  const readerPagesAhead = 5;
  const readerPagesBehind = 3;
  const scrollDirection = shallowRef<"next" | "previous">();
  watch(navigation.readerRevision, () => (scrollDirection.value = undefined), { flush: "post" });
  watch([readerChapter, readerIndex], ([chapter, index], [previousChapter, previousIndex]) => {
    if (chapter !== previousChapter) {
      scrollDirection.value = chapter < previousChapter ? "previous" : "next";
    } else if (index !== previousIndex) {
      scrollDirection.value = index < previousIndex ? "previous" : "next";
    }
  });
  const readerBuffer = computed(() => {
    const first = readerFrames.value[0];
    const last = readerFrames.value.at(-1);
    const chapters = readingQueue.value;
    const head: string[] = [];
    const tail: string[] = [];
    if (first && hasPrevious.value && !loadPreviousFailure.value) {
      const chapter = first.index > 1 ? first.chapter : first.chapter - 1;
      const index = first.index > 1 ? first.index - 1 : chapters?.[chapter]?.pages || 0;
      head.push(`${chapter}:${index}`);
      if (index > 1) {
        head.unshift(`${chapter}:${index - 1}`);
      }
    }
    if (last && hasMore.value && !loadMoreFailure.value) {
      if (canLoadNextPage.value) {
        const total = readerSections.value.at(-1)?.page.total;
        tail.push(`${last.chapter}:${last.index + 1}`);
        if (!total || last.index + 2 <= total) {
          tail.push(`${last.chapter}:${last.index + 2}`);
        }
      } else {
        tail.push(`${last.chapter + 1}:1`);
      }
    }
    return { head, tail };
  });

  return { readerPagesAhead, readerPagesBehind, readerBuffer, scrollDirection };
}

function useReaderPreloadDirection(
  navigation: Navigation,
  { readerPreview }: ReturnType<typeof useReaderControls>,
  {
    activeFramePosition,
    readerFrames,
    readerPagesAhead,
    readerPagesBehind,
    scrollDirection,
  }: ReturnType<typeof useReaderBuffer>,
) {
  const {
    activeReader: reader,
    pending,
    loadingMore,
    loadingPrevious,
    hasPrevious,
    loadPreviousFailure,
    loadMoreFailure,
    canLoadNextPage,
    canLoadNextChapter,
  } = navigation;
  const readerPreloadDirection = computed(() => {
    const position = activeFramePosition.value;
    if (position < 0 || readerPreview.value || pending.value || loadingMore.value || loadingPrevious.value) {
      return undefined;
    }

    const ahead = readerFrames.value.length - 1 - position;
    const needPrevious = position < readerPagesBehind && hasPrevious.value && !loadPreviousFailure.value;
    const needNext =
      !loadMoreFailure.value &&
      ((canLoadNextPage.value && ahead < readerPagesAhead) || (canLoadNextChapter.value && ahead === 0));

    // 两端同时缺页时顺着阅读方向补，优先加载用户即将看到的内容。
    if (needPrevious && needNext && scrollDirection.value) {
      return scrollDirection.value;
    }
    if (needPrevious && (!needNext || position < ahead)) {
      return "previous";
    }
    return needNext ? "next" : undefined;
  });

  const canPreloadAtBottom = computed(
    () => !reader.value || (canLoadNextChapter.value && !readerPreview.value && !loadingPrevious.value),
  );

  return { readerPreloadDirection, canPreloadAtBottom };
}

/**
 * 把阅读控件、图片缓冲区和滚动动作接到当前阅读页面。
 *
 * @param options 构造时所需的选项，字段含义见对应类型。
 * @return 界面需要的正文帧、阅读控件、预加载状态和滚动动作。
 */
export function useReader(options: ReaderOptions) {
  const { app, navigation } = options;
  const controls = useReaderControls(options);
  const scroll = useReaderScroll(options, controls);
  const buffer = useReaderBuffer(options);
  const preloads = useReaderPreloadDirection(navigation, controls, buffer);
  const playback = useReaderPlayback(navigation, buffer, app, options.viewActive, controls.clearReaderPreview);
  watch(controls.readerProgressDragging, (dragging) => {
    if (dragging) {
      playback.playing.value = false;
    }
  });
  const prefs = usePreferencesStore();
  const pageRange = computed(() => {
    const [first, second] = playback.visibleFrames.value;
    if (first && second && controls.readerPreview.value === undefined) {
      return prefs.readerRtl ? [second.index, first.index].join("–") : [first.index, second.index].join("–");
    }
  });
  const retried = new Set<string>();
  watch(navigation.readerRevision, () => retried.clear(), { flush: "sync" });
  watch(
    () => playback.visibleFrames.value.filter((frame) => buffer.brokenImages.has(frame.href)),
    (frames) => {
      for (const frame of frames) {
        if (frame.reloadHref && prefs.options.retry && !retried.has(frame.href) && !frame.recovering) {
          retried.add(frame.href);
          void buffer.retryImage(frame);
        } else if (!buffer.retryingImages.has(frame.href)) {
          playback.playing.value = false;
        }
      }
    },
  );
  onMounted(async () => {
    await nextTick();
    if (document.activeElement === document.body) {
      app.value?.focus({ preventScroll: true });
    }
  });

  return {
    ...controls,
    ...scroll,
    ...buffer,
    ...preloads,
    ...playback,
    pageRange,
    reducedMotion: options.reducedMotion,
  };
}
