import { elementScroll, useVirtualizer, type Range } from "@tanstack/vue-virtual";
import { useDebounceFn, useEventListener, useResizeObserver } from "@vueuse/core";
import { computed, nextTick, onScopeDispose, shallowReactive, shallowRef, watch, type Ref } from "vue";
import type { ReaderFrame } from "@better-eh/core";
import { afterRenderedFrame } from "../utils/after-rendered-frame";
import type { ReaderHistoryAnchor } from "../utils/reader-frames";

/**
 * 阅读器虚拟列表布局、预加载和滚动跟踪需要的数据。
 */
export interface ReaderVirtualizerProps {
  /**
   * 承载阅读内容或列表的滚动元素。
   */
  viewport: HTMLElement | null;
  /**
   * 插入内容或测量图片时保持滚动边缘位置。
   *
   * @return 找到可用锚点并保持了它的位置时返回真。
   */
  preserveEdgePosition: () => Promise<boolean>;
  /**
   * 当前已经加载的正文帧。
   */
  frames: readonly (ReaderFrame & {
    /**
     * 帧所属章节在阅读队列中的索引。
     */
    chapter: number;
  })[];
  /**
   * 阅读位置之后应保留或预加载的页数。
   */
  pagesAhead: number;
  /**
   * 阅读位置之前应保留或预加载的页数。
   */
  pagesBehind: number;
  /**
   * 拖动进度条等交互期间是否暂停邻页预加载。
   */
  preloadPaused: boolean;
  /**
   * 阅读器两端为尚未加载内容保留的占位记录。
   */
  buffer: {
    /**
     * 阅读位置之前的缓冲占位键。
     */
    head: readonly string[];
    /**
     * 阅读位置之后的缓冲占位键。
     */
    tail: readonly string[];
  };
  /**
   * 容器记录的纵向滚动位置，单位为像素。
   */
  scrollTop: number;
  /**
   * 是否根据当前视口位置更新阅读页码。
   */
  trackPosition: boolean;
  /**
   * 是否正在执行返回顶部操作。
   */
  returningToTop: boolean;
  /**
   * 当前加载失败、等待重试的图片地址。
   */
  brokenImages: ReadonlySet<string>;
  /**
   * 加载前一页或上一章失败时显示的说明。
   */
  loadPreviousFailure?: string;
}

type ReaderSlot =
  | {
      /**
       * 用于查词或标记这条记录的稳定键。
       */
      key: string;
      /**
       * 正文图片所在的阅读帧。
       */
      frame: ReaderVirtualizerProps["frames"][number];
      /**
       * 条目在列表中的零起始序号。
       */
      position: number;
    }
  | {
      /**
       * 用于查词或标记这条记录的稳定键。
       */
      key: string;
    };

interface ReaderResizeAnchor {
  /**
   * 指向这条记录对应的站内地址。
   */
  href: string;
  /**
   * 上次阅读进度或在当前图片内的相对位置。
   */
  progress: number;
}

interface ReaderSeek {
  /**
   * 指向这条记录对应的站内地址。
   */
  href: string;
}

interface ResizeSnapshot {
  /**
   * 恢复位置时要对齐的画廊卡片或阅读页。
   */
  anchor: ReaderResizeAnchor;
  /**
   * 容器记录的纵向滚动位置，单位为像素。
   */
  scrollTop: number;
}

interface ReaderImageSize {
  /**
   * 宽度，单位为像素。
   */
  width: number;
  /**
   * 高度，单位为像素。
   */
  height: number;
}

/**
 * 按正文图片尺寸计算虚拟位置，并在跳页或恢复历史时对齐锚点。
 *
 * @param props 界面传入的阅读布局和预加载选项，详见对应类型。
 * @param framesElement 正文虚拟列表的根元素。
 * @param heightProbe 测量适屏模式最大图片高度使用的元素。
 * @param fitWidth 是否按容器宽度铺放正文图片。
 * @param showPage 阅读位置变化时接收章节和页码的回调。
 * @return 虚拟布局、大小测量以及跳到指定页的方法。
 */
export function useReaderVirtualizer(
  props: ReaderVirtualizerProps,
  framesElement: Readonly<Ref<HTMLElement | null>>,
  heightProbe: Readonly<Ref<HTMLElement | null>>,
  fitWidth: Readonly<Ref<boolean>>,
  showPage: (chapter: number, index: number) => void,
) {
  const gap = 18;
  const minHeight = 180;
  const geometry = shallowRef({ width: 0, maxHeight: 0, viewportHeight: 0, offset: 0, widthMode: false });
  const endSpace = shallowRef(0);
  const focusedPage = shallowRef<string>();
  const seekingPage = shallowRef<ReaderSeek>();
  const restoringPage = shallowRef<ReaderResizeAnchor>();
  const prepending = shallowRef(false);
  let scrollWrite = 0;
  let savedResize: ResizeSnapshot | undefined;
  const imageSizes = shallowReactive(new Map<string, ReaderImageSize>());
  const restoreAfterResize = useDebounceFn(restorePosition, 80);
  // 第一次向前加载完成后才扩展前置缓冲，避免初次进入时顶开起始页。
  const entryPage = props.frames[0]?.href;
  const headBuffer = computed(() => (props.frames[0]?.href !== entryPage ? props.buffer.head : []));
  const slots = computed<ReaderSlot[]>(() => [
    ...headBuffer.value.map((key) => ({ key })),
    ...props.frames.map((frame, position) => ({ key: `${frame.chapter}:${frame.index}`, frame, position })),
    ...props.buffer.tail.map((key) => ({ key })),
  ]);

  function edgeTranslation(container: HTMLElement): number {
    const transform = container.closest("main")?.style.transform;
    return transform ? new DOMMatrixReadOnly(transform).m42 : 0;
  }

  function updateGeometry(): void {
    const container = framesElement.value;
    const viewport = props.viewport;
    const probe = heightProbe.value;
    if (!container || !viewport || !probe || !container.clientWidth) {
      return;
    }
    const bounds = container.getBoundingClientRect();
    const width = bounds.width;
    const viewportHeight = viewport.clientHeight;
    const maxHeight = Number.parseFloat(getComputedStyle(probe).maxHeight) || Math.max(360, viewportHeight * 0.69);
    const offset = bounds.top - viewport.getBoundingClientRect().top + viewport.scrollTop - edgeTranslation(container);
    const widthMode = fitWidth.value;
    const previous = geometry.value;
    const reflow =
      width !== previous.width ||
      maxHeight !== previous.maxHeight ||
      viewportHeight !== previous.viewportHeight ||
      widthMode !== previous.widthMode;
    const restoring = restoringPage.value;
    const anchor =
      reflow && previous.width && props.trackPosition && !props.returningToTop && !seekingPage.value
        ? (restoring ?? savedResize?.anchor ?? captureResizeAnchor(viewport))
        : undefined;
    const request = anchor && { ...anchor };
    if (request) {
      restoringPage.value = request;
    }
    if (reflow || Math.abs(offset - previous.offset) > 0.5) {
      geometry.value = { width, maxHeight, viewportHeight, offset, widthMode };
    }
    if (request) {
      void restoreAfterResize(viewport, container, request);
    }
  }

  function captureResizeAnchor(viewport: HTMLElement): ReaderResizeAnchor | undefined {
    if (viewport.scrollTop <= 1) {
      return;
    }
    const line = viewport.scrollTop + Math.floor(geometry.value.viewportHeight / 3);
    const row = virtualizer.value.getVirtualItemForOffset(line);
    const slot = row && slots.value[row.index];
    const frame = slot && "frame" in slot ? slot.frame : undefined;
    if (row && frame) {
      return { href: frame.href, progress: Math.max(0, Math.min(1, (line - row.start) / row.size)) };
    }
  }

  function dimensions(frame: ReaderFrame) {
    return imageSizes.get(frame.image) ?? frame;
  }

  function estimateHeight(frame: ReaderFrame, width: number, maxHeight: number, widthMode: boolean): number {
    const size = dimensions(frame);
    const ratio = size.width && size.height ? size.height / size.width : 1.4;
    const scaled = widthMode ? width * ratio : Math.min(maxHeight, Math.min(width, size.width || width) * ratio);
    return Math.max(minHeight, scaled);
  }

  const rangeExtractor = computed(() => {
    // 焦点所在页和跳转目标即使在可见范围外，也要先保留节点，避免丢失焦点或无法定位。
    const retained = [focusedPage.value, (seekingPage.value ?? restoringPage.value)?.href]
      .filter(Boolean)
      .map((href) => slots.value.findIndex((slot) => "frame" in slot && slot.frame.href === href));
    const pagesBehind = props.preloadPaused ? 0 : props.pagesBehind;
    const pagesAhead = props.preloadPaused ? 0 : props.pagesAhead;
    return ({ startIndex, endIndex, count }: Range) => {
      const start = Math.max(0, startIndex - pagesBehind);
      const end = Math.min(count - 1, endIndex + pagesAhead);
      const range = Array.from({ length: end - start + 1 }, (_, index) => start + index);
      for (const index of retained) {
        if (index >= 0 && (index < start || index > end) && !range.includes(index)) {
          range.push(index);
        }
      }
      return range.sort((a, b) => a - b);
    };
  });

  const virtualizer = useVirtualizer<HTMLElement, HTMLElement>(
    computed(() => {
      const rows = slots.value;
      const { width, maxHeight, offset, widthMode, viewportHeight } = geometry.value;
      return {
        count: rows.length,
        enabled: width > 0,
        // 在头部插入新页时，按尾端对齐才能让原本正在看的内容留在原处。
        anchorTo: prepending.value ? "end" : "start",
        getScrollElement: () => props.viewport,
        getItemKey: (position: number) => rows[position]?.key ?? position,
        estimateSize: (position: number) => {
          const row = rows[position];
          return row && "frame" in row
            ? estimateHeight(row.frame, width, maxHeight, widthMode)
            : Math.max(minHeight, maxHeight / 2, viewportHeight / 2);
        },
        gap,
        paddingEnd: gap,
        scrollMargin: offset,
        scrollToFn(offset, options, instance) {
          const viewport = instance.scrollElement;
          if (!viewport) {
            return;
          }
          const write = ++scrollWrite;
          const apply = () => {
            if (write !== scrollWrite || props.viewport !== viewport) {
              return;
            }
            const before = viewport.scrollTop;
            elementScroll(offset, options, instance);
            if (savedResize && Math.abs(before - savedResize.scrollTop) <= 1) {
              savedResize.scrollTop = viewport.scrollTop;
            }
          };
          // 先等 Vue 应用新的虚拟位置，再写入与之对应的滚动偏移。
          if (options.behavior === undefined || options.adjustments !== undefined) {
            queueMicrotask(() => void nextTick(apply));
          } else {
            apply();
          }
        },
        rangeExtractor: rangeExtractor.value,
        useAnimationFrameWithResizeObserver: true,
      };
    }),
  );

  const totalHeight = computed(() => virtualizer.value.getTotalSize());
  const rendered = computed(() => {
    const { offset } = geometry.value;
    return virtualizer.value.getVirtualItems().flatMap((item) => {
      const slot = slots.value[item.index];
      if (!slot || !("frame" in slot)) {
        return [];
      }
      const { frame, position } = slot;
      const size = dimensions(frame);
      return [
        {
          frame,
          position,
          top: item.start - offset,
          width: size.width,
          height: size.height,
          // 重新排版时让渲染帧的高度与虚拟占位一致。
          pageHeight: item.size,
        },
      ];
    });
  });
  const renderedBuffer = computed(() =>
    virtualizer.value.getVirtualItems().flatMap((item) => {
      const slot = slots.value[item.index];
      if (!slot || "frame" in slot) {
        return [];
      }
      return [{ key: slot.key, top: item.start - geometry.value.offset, height: item.size }];
    }),
  );

  function observeViewport() {
    useEventListener(
      () => props.viewport,
      "scroll",
      () => {
        const viewport = props.viewport;
        if (!viewport || !savedResize || restoringPage.value) {
          return;
        }
        const lastTop = savedResize.scrollTop;
        const clampedTop = Math.min(lastTop, Math.max(0, viewport.scrollHeight - viewport.clientHeight));
        if (Math.abs(viewport.scrollTop - lastTop) > 1 && Math.abs(viewport.scrollTop - clampedTop) > 1) {
          savedResize = undefined;
        }
      },
      { passive: true },
    );

    watch(
      [() => props.returningToTop, seekingPage, restoringPage],
      ([returning, seeking, restoring]) => {
        if (returning || seeking) {
          savedResize = undefined;
        }
        virtualizer.value.shouldAdjustScrollPositionOnItemSizeChange =
          returning || seeking || restoring ? () => false : undefined;
      },
      { immediate: true, flush: "sync" },
    );

    watch([framesElement, () => props.viewport, () => props.loadPreviousFailure, fitWidth], updateGeometry, {
      flush: "post",
    });
    let resizeFrame = 0;
    useResizeObserver(
      () => [props.viewport, framesElement.value, framesElement.value?.closest("main")],
      () => {
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(updateGeometry);
      },
    );
    onScopeDispose(() => {
      scrollWrite += 1;
      cancelAnimationFrame(resizeFrame);
      restoringPage.value = undefined;
    });
    watch(
      [() => geometry.value.width, () => geometry.value.maxHeight, () => geometry.value.widthMode],
      () => {
        virtualizer.value.measure();
      },
      { flush: "post" },
    );

    watch(
      [() => props.scrollTop, () => props.trackPosition, rendered],
      () => {
        const viewport = props.viewport;
        if (!viewport || !props.trackPosition || seekingPage.value || restoringPage.value) {
          return;
        }
        const line = Math.floor(viewport.clientHeight / 3) + viewport.scrollTop;
        const items = virtualizer.value.getVirtualItems();
        const item = items.find(({ start, end }) => end > line && start < line + 24);
        const slot = item && slots.value[item.index];
        const frame = slot && "frame" in slot ? slot.frame : undefined;
        if (frame) {
          showPage(frame.chapter, frame.index);
        }
      },
      { flush: "post" },
    );
  }

  function restoreOnPrepend() {
    watch(
      () => slots.value[0]?.key,
      (first, previous) => {
        if (!previous || !first || !slots.value.some((slot) => slot.key === previous)) {
          return;
        }
        const viewport = props.viewport;
        const container = framesElement.value;
        const main = container?.closest("main");
        if (viewport && container && main) {
          // 向前插入内容前先保留视口下方的空白，短尾页才不会跳位。
          const bottom =
            container.getBoundingClientRect().bottom -
            edgeTranslation(container) +
            endSpace.value +
            parseFloat(getComputedStyle(main).paddingBottom);
          const unused = viewport.getBoundingClientRect().bottom - bottom;
          if (unused > 0) {
            endSpace.value += Math.ceil(unused);
          }
        }
        prepending.value = true;
        void nextTick(() => (prepending.value = false));
      },
      { flush: "sync" },
    );
  }

  function recordImageSize(position: number, url: string, event: Event): void {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.naturalWidth || !image.naturalHeight) {
      return;
    }
    const frame = props.frames[position];
    if (frame?.image !== url) {
      return;
    }
    const previous = dimensions(frame);
    if (previous.width === image.naturalWidth && previous.height === image.naturalHeight) {
      return;
    }
    void props.preserveEdgePosition();
    imageSizes.set(url, { width: image.naturalWidth, height: image.naturalHeight });
    const { width, maxHeight, widthMode } = geometry.value;
    virtualizer.value.resizeItem(
      position + headBuffer.value.length,
      estimateHeight(frame, width, maxHeight, widthMode),
    );
  }

  async function restorePosition(
    viewport: HTMLElement,
    container: HTMLElement,
    request: ReaderResizeAnchor,
  ): Promise<void> {
    await afterRenderedFrame();
    if (restoringPage.value !== request) {
      return;
    }
    const index = props.frames.findIndex((frame) => frame.href === request.href);
    const target = container.querySelector<HTMLElement>(`[data-index="${index}"]`);
    if (target && props.trackPosition && !props.returningToTop && !seekingPage.value) {
      const bounds = target.getBoundingClientRect();
      const offset =
        Math.floor(viewport.clientHeight / 3) -
        Math.min(Math.max(0, bounds.height - 1), bounds.height * request.progress);
      const top = bounds.top - viewport.getBoundingClientRect().top + viewport.scrollTop - offset;
      viewport.scrollTo({ top: Math.round(top), behavior: "instant" });
      savedResize = { anchor: request, scrollTop: viewport.scrollTop };
    }
    restoringPage.value = undefined;
  }

  function findPage(container: HTMLElement, chapter: number, index: number): HTMLElement | null {
    return container.querySelector<HTMLElement>(`[data-reader-chapter="${chapter}"][data-reader-index="${index}"]`);
  }

  function captureHistoryAnchor(chapter: number, index: number): ReaderHistoryAnchor | undefined {
    const viewport = props.viewport;
    const container = framesElement.value;
    const frame = props.frames.find((frame) => frame.chapter === chapter && frame.index === index);
    if (!viewport || !container || !frame) {
      return;
    }
    const bounds = findPage(container, chapter, index)?.getBoundingClientRect();
    const line = viewport.getBoundingClientRect().top + Math.floor(viewport.clientHeight / 3);
    // 按图内比例保存位置，横竖屏切换后仍能回到同一段内容。
    return {
      chapter,
      index,
      href: frame.href,
      atStart: viewport.scrollTop <= 1,
      progress: bounds?.height ? (line - bounds.top + edgeTranslation(container)) / bounds.height : undefined,
      imageSizes: new Map(imageSizes),
    };
  }

  // 用视口上三分之一的位置还原历史锚点，跳页时则避开固定的阅读菜单。
  function targetScrollTop(
    target: HTMLElement,
    viewport: HTMLElement,
    container: HTMLElement,
    anchor?: ReaderHistoryAnchor,
  ): number {
    const bounds = target.getBoundingClientRect();
    const viewportBounds = viewport.getBoundingClientRect();
    const line = Math.floor(viewport.clientHeight / 3);
    const headerHeight = viewport.querySelector<HTMLElement>(".masthead")?.offsetHeight ?? 0;
    const offset =
      anchor?.progress === undefined
        ? Math.min(line, Math.max(headerHeight + 8, line - bounds.height / 2))
        : line - bounds.height * anchor.progress;
    const position = bounds.top - viewportBounds.top + viewport.scrollTop - (anchor ? edgeTranslation(container) : 0);
    return anchor?.atStart ? 0 : Math.max(0, Math.round(position - offset));
  }

  async function waitForPage(
    container: HTMLElement,
    chapter: number,
    index: number,
    signal: AbortSignal,
    anchor?: ReaderHistoryAnchor,
  ) {
    if (anchor) {
      updateGeometry();
    }
    await nextTick();
    let target = findPage(container, chapter, index);
    if (anchor && !target && !signal.aborted) {
      await afterRenderedFrame();
      target = findPage(container, chapter, index);
    }
    return target;
  }

  async function scrollToPage(
    chapter: number,
    index: number,
    signal: AbortSignal,
    anchor?: ReaderHistoryAnchor,
  ): Promise<boolean> {
    const viewport = props.viewport;
    const container = framesElement.value;
    const frame = props.frames.find(
      (frame) => frame.chapter === chapter && frame.index === index && (!anchor || anchor.href === frame.href),
    );
    if (!viewport || !container || !frame || signal.aborted) {
      return false;
    }
    const request = { href: frame.href };
    seekingPage.value = request;
    restoringPage.value = undefined;
    try {
      const target = await waitForPage(container, chapter, index, signal, anchor);
      if (!target || signal.aborted) {
        return false;
      }
      const top = targetScrollTop(target, viewport, container, anchor);
      const extra = Math.ceil(top - (viewport.scrollHeight - viewport.clientHeight));
      if (extra > 0) {
        // 末页后没有足够的滚动空间时先补齐，避免浏览器把目标位置截回底端。
        endSpace.value += extra;
        await nextTick();
      }
      if (signal.aborted) {
        return false;
      }
      if (anchor) {
        // 虚拟列表挂载时可能已排入使用旧偏移的写入，需要让它作废。
        scrollWrite += 1;
        viewport.scrollTo({ top, behavior: "instant" });
      } else {
        virtualizer.value.scrollToOffset(top, { behavior: "instant" });
      }
      return true;
    } finally {
      if (seekingPage.value === request) {
        seekingPage.value = undefined;
      }
    }
  }

  function restoreHistoryAnchor(anchor: ReaderHistoryAnchor, signal: AbortSignal): Promise<boolean> {
    if (!signal.aborted && anchor.imageSizes.size) {
      for (const [url, size] of anchor.imageSizes) {
        imageSizes.set(url, size);
      }
      // 图片重新挂载时，先用上次访问测出的尺寸恢复布局。
      virtualizer.value.measure();
    }
    return scrollToPage(anchor.chapter, anchor.index, signal, anchor);
  }

  restoreOnPrepend();
  observeViewport();
  return {
    rendered,
    renderedBuffer,
    totalHeight,
    endSpace,
    focusedPage,
    recordImageSize,
    scrollToPage,
    captureHistoryAnchor,
    restoreHistoryAnchor,
  };
}
