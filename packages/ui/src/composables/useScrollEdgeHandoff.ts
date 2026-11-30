import type { Ref } from "vue";
import type { Pull } from "../utils/types/scroll-edge-momentum";
import type { useScrollEdgeStretch } from "./useScrollEdgeStretch";

/**
 * 内容在边缘加载出来时，将手势留下的拉伸交给新出现的滚动空间。
 *
 * @param surface 接收滚动的容器。
 * @param stretch 当前拉伸状态和校正位移的方法。
 * @return 捕获加载锚点、重新检查边缘和释放剩余位移的方法。
 */
export function useScrollEdgeHandoff(
  surface: Readonly<Ref<HTMLElement | null>>,
  stretch: Pick<
    ReturnType<typeof useScrollEdgeStretch>,
    | "feedback"
    | "direction"
    | "dragging"
    | "indicator"
    | "scrollFromEdge"
    | "edgeDistance"
    | "atEdge"
    | "leaveEdge"
    | "settleCarriedOffset"
  >,
) {
  const { direction, dragging, indicator, scrollFromEdge, edgeDistance, atEdge, leaveEdge, settleCarriedOffset } =
    stretch;
  const { carriedOffset, totalOffset } = stretch.feedback;

  function absorbOffset(element: HTMLElement, pixels: number): void {
    const before = element.scrollTop;
    element.scrollTo({ top: before - direction * pixels, behavior: "instant" });
    scrollFromEdge.value = Math.max(0, edgeDistance(element));
    const remaining = pixels + direction * (element.scrollTop - before);
    // 新加载出的可滚动范围不够长时，先保留无法交给原生滚动的那段位移。
    carriedOffset.value = remaining > 1 ? remaining : 0;
  }

  function releaseCarriedOffset(velocity: number): boolean {
    if (!carriedOffset.value) {
      return false;
    }
    const element = surface.value;
    if (element && edgeDistance(element) > 1) {
      absorbOffset(element, carriedOffset.value);
    }
    if (!carriedOffset.value) {
      return false;
    }
    settleCarriedOffset(velocity);
    return true;
  }

  function captureLoad(getPull: () => Pull | undefined) {
    const current = getPull();
    const element = surface.value;
    if (!current || !element || indicator.value === "refresh") {
      return;
    }
    if (
      !current.loadingHandoff &&
      (indicator.value || !totalOffset.value || (!dragging.value && !current.holdingSpring))
    ) {
      return;
    }
    return {
      anchor: current.layoutAnchor,
      restore(anchor: HTMLElement | undefined, shift: number): boolean {
        if (getPull() !== current || surface.value !== element) {
          return false;
        }
        // DOM 重排已经移动过锚点。把这部分位移扣掉，再将剩余拉伸换成原生滚动。
        const pixels = totalOffset.value - direction * shift;
        leaveEdge(current);
        absorbOffset(element, pixels);
        current.loadingHandoff = true;
        current.layoutAnchor = anchor;
        current.lastEdgeDistance = Math.max(0, edgeDistance(element));
        current.velocity = 0;
        return true;
      },
    };
  }

  function reconcileEdge(current: Pull | undefined): void {
    const element = surface.value;
    if (element) {
      scrollFromEdge.value = Math.max(0, edgeDistance(element));
    }
    if (!current || !element || atEdge(element, window.visualViewport)) {
      return;
    }
    if (carriedOffset.value && edgeDistance(element) > 1) {
      absorbOffset(element, carriedOffset.value);
    }
    if (current.edge && !atEdge(element, window.visualViewport)) {
      leaveEdge(current, true);
      if (current.scale <= 1.01) {
        current.nativeScroll = true;
      }
    }
  }

  return { captureLoad, reconcileEdge, releaseCarriedOffset };
}
