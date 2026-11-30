import { elementScroll, type Virtualizer } from "@tanstack/vue-virtual";
import { useDebounceFn, useEventListener, useResizeObserver } from "@vueuse/core";
import { nextTick, onScopeDispose, shallowRef, watch, type Ref } from "vue";
import { afterRenderedFrame } from "../utils/after-rendered-frame";
import type { ReaderSlot, ReaderVirtualizerProps } from "./reader-virtualizer-types";

interface ViewportLayout {
  /**
   * 当前正文与占位的排列顺序。
   */
  slots: Readonly<Ref<readonly ReaderSlot[]>>;
  /**
   * 用于测量行并取得滚动锚点的虚拟列表。
   */
  virtualizer: Readonly<Ref<Virtualizer<HTMLElement, HTMLElement>>>;
}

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

/**
 * 测量阅读器视口，在变宽、旋转或向前补页时保持正文位置。
 *
 * @param props 滚动容器、画廊数据和当前阅读状态。
 * @param framesElement 正文虚拟列表的根元素。
 * @param heightProbe 用于探测适屏高度的元素。
 * @param fitWidth 当前是否按宽度铺放图片。
 * @return 布局尺寸、滚动写入方法以及挂接视口观察的方法。
 */
export function useReaderViewport(
  props: ReaderVirtualizerProps,
  framesElement: Readonly<Ref<HTMLElement | null>>,
  heightProbe: Readonly<Ref<HTMLElement | null>>,
  fitWidth: Readonly<Ref<boolean>>,
) {
  const geometry = shallowRef({ width: 0, maxHeight: 0, viewportHeight: 0, offset: 0, widthMode: false });
  const endSpace = shallowRef(0);
  const seekingPage = shallowRef<ReaderSeek>();
  const restoringPage = shallowRef<ReaderResizeAnchor>();
  const prepending = shallowRef(false);
  let scrollWrite = 0;
  let savedResize: ResizeSnapshot | undefined;

  function invalidateScrollWrites(): void {
    scrollWrite += 1;
  }

  function edgeTranslation(container: HTMLElement): number {
    const transform = container.closest("main")?.style.transform;
    return transform ? new DOMMatrixReadOnly(transform).m42 : 0;
  }

  const writeScroll: typeof elementScroll<HTMLElement> = (offset, options, instance) => {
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
  };

  function observe(layout: ViewportLayout) {
    const { slots, virtualizer } = layout;

    const restoreAfterResize = useDebounceFn(restorePosition, 80);
    restoreOnPrepend();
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
      invalidateScrollWrites();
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
      const offset =
        bounds.top - viewport.getBoundingClientRect().top + viewport.scrollTop - edgeTranslation(container);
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

    return { updateGeometry };
  }

  return {
    geometry,
    endSpace,
    seekingPage,
    restoringPage,
    prepending,
    writeScroll,
    invalidateScrollWrites,
    edgeTranslation,
    observe,
  };
}
