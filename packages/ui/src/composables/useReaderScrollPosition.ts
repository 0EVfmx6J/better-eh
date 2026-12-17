import { nextTick, watch, type Ref } from "vue";
import { afterRenderedFrame } from "../utils/after-rendered-frame";
import type { ReaderHistoryAnchor } from "../utils/types/reader-frames";
import type { ReaderVirtualizerProps } from "./types/reader-virtualizer";
import type { useReaderViewport } from "./useReaderViewport";
import type { useReaderVirtualLayout } from "./useReaderVirtualLayout";

/**
 * 跟踪当前阅读页，并在跳页或恢复历史时滚到指定位置。
 *
 * @param props 当前阅读帧和阅读位置跟踪状态。
 * @param framesElement 正文列表的根元素。
 * @param viewportState 视口位置、跳转状态和滚动校正方法。
 * @param layout 已加载的虚拟帧及其图片尺寸。
 * @param updateGeometry 在恢复旧位置前即时测量视口。
 * @param showPage 当前章节或页码发生变化时通知上层。
 * @return 跳页、保存历史锚点和恢复历史锚点的方法。
 */
export function useReaderScrollPosition(
  props: ReaderVirtualizerProps,
  framesElement: Readonly<Ref<HTMLElement | null>>,
  viewportState: Pick<
    ReturnType<typeof useReaderViewport>,
    "endSpace" | "seekingPage" | "restoringPage" | "edgeTranslation" | "invalidateScrollWrites"
  >,
  layout: Pick<
    ReturnType<typeof useReaderVirtualLayout>,
    "slots" | "virtualizer" | "rendered" | "snapshotImageSizes" | "restoreImageSizes"
  >,
  updateGeometry: () => void,
  showPage: (chapter: number, index: number) => void,
) {
  const { endSpace, seekingPage, restoringPage, edgeTranslation } = viewportState;
  const { slots, virtualizer, rendered } = layout;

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
      imageSizes: layout.snapshotImageSizes(),
    };
  }

  /**
   * 用视口上三分之一的位置还原历史锚点，跳页时则避开固定的阅读菜单。
   */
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
        viewportState.invalidateScrollWrites();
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
      layout.restoreImageSizes(anchor.imageSizes);
    }
    return scrollToPage(anchor.chapter, anchor.index, signal, anchor);
  }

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

  return { scrollToPage, captureHistoryAnchor, restoreHistoryAnchor };
}
