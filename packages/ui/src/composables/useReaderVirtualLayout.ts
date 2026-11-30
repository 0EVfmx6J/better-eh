import { useVirtualizer, type Range } from "@tanstack/vue-virtual";
import { computed, shallowReactive, shallowRef } from "vue";
import type { ReaderFrame } from "@better-eh/core";
import type { ReaderHistoryAnchor } from "../utils/types/reader-frames";
import type { ReaderSlot, ReaderVirtualizerProps } from "./types/reader-virtualizer";
import type { useReaderViewport } from "./useReaderViewport";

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
 * 计算正文页和占位的虚拟布局，并根据实际图片尺寸修正高度。
 *
 * @param props 当前阅读帧、缓冲区和预加载偏好。
 * @param viewport 视口测量结果、滚动写入方法和需要保留在 DOM 中的目标页。
 * @return 虚拟列表实例、渲染数据和图片尺寸操作。
 */
export function useReaderVirtualLayout(
  props: ReaderVirtualizerProps,
  viewport: Pick<
    ReturnType<typeof useReaderViewport>,
    "geometry" | "seekingPage" | "restoringPage" | "prepending" | "writeScroll"
  >,
) {
  const { geometry, seekingPage, restoringPage, prepending, writeScroll } = viewport;
  const gap = 18;
  const minHeight = 180;
  const focusedPage = shallowRef<string>();
  const imageSizes = shallowReactive(new Map<string, ReaderImageSize>());
  // 第一次向前加载完成后才扩展前置缓冲，避免初次进入时顶开起始页。
  const entryPage = props.frames[0]?.href;
  const headBuffer = computed(() => (props.frames[0]?.href !== entryPage ? props.buffer.head : []));
  const slots = computed<ReaderSlot[]>(() => [
    ...headBuffer.value.map((key) => ({ key })),
    ...props.frames.map((frame, position) => ({ key: `${frame.chapter}:${frame.index}`, frame, position })),
    ...props.buffer.tail.map((key) => ({ key })),
  ]);

  function dimensions(frame: ReaderFrame) {
    return imageSizes.get(frame.image) ?? frame;
  }

  function estimateHeight(frame: ReaderFrame, width: number, maxHeight: number, widthMode: boolean): number {
    const size = dimensions(frame);
    const ratio = size.width && size.height ? size.height / size.width : 1.4;
    const scaled = widthMode ? width * ratio : Math.min(maxHeight, Math.min(width, size.width || width) * ratio);
    return Math.max(minHeight, scaled);
  }

  const virtualizer = createVirtualizer();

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

  function createVirtualizer() {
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

    return useVirtualizer<HTMLElement, HTMLElement>(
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
          scrollToFn: writeScroll,
          rangeExtractor: rangeExtractor.value,
          useAnimationFrameWithResizeObserver: true,
        };
      }),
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

  function snapshotImageSizes() {
    return new Map(imageSizes);
  }

  function restoreImageSizes(sizes: ReaderHistoryAnchor["imageSizes"]): void {
    for (const [url, size] of sizes) {
      imageSizes.set(url, size);
    }
    // 图片重新挂载时，先用上次访问测出的尺寸恢复布局。
    virtualizer.value.measure();
  }

  return {
    slots,
    virtualizer,
    rendered,
    renderedBuffer,
    totalHeight,
    focusedPage,
    recordImageSize,
    snapshotImageSizes,
    restoreImageSizes,
  };
}
