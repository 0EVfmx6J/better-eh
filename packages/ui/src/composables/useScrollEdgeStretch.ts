import { computed, shallowRef, type Ref } from "vue";
import { touchSlop, applyEdgeResistance, isAtEdge, removeEdgeResistance } from "../utils/scroll-edge-geometry";
import type { Pull } from "../utils/types/scroll-edge-momentum";
import { useScrollEdgeMotion } from "./useScrollEdgeMotion";

const triggerDistance = 56;
const maxDistance = 150;

/**
 * 管理边缘的拉伸、回弹和提示状态，将手指移动换算为正文位移。
 *
 * @param edge 控制的是滚动容器的顶部还是底部。
 * @param indicatorEnabled 当前是否应显示刷新或结束提示。
 * @param bounceAtLoadingEdge 当前边缘是否可以通过预加载继续延伸。
 * @param reducedMotion 系统是否要求减少动画。
 * @return 边缘位移、提示状态以及移动或释放拉伸的方法。
 */
export function useScrollEdgeStretch(
  edge: "top" | "bottom",
  indicatorEnabled: Readonly<Ref<boolean>>,
  bounceAtLoadingEdge: Readonly<Ref<boolean>>,
  reducedMotion: Readonly<Ref<boolean>>,
) {
  const bottom = edge === "bottom";
  const edgeIndicator = bottom ? "limit" : "refresh";
  const blocked = computed(() => !indicatorEnabled.value && !bounceAtLoadingEdge.value);
  const direction = bottom ? -1 : 1;
  const { position, settle, rebound: playRebound, stop: stopMotion } = useScrollEdgeMotion(reducedMotion);
  const dragging = shallowRef(false);
  const indicator = shallowRef<"refresh" | "limit">();
  const scale = shallowRef(1);
  const distance = computed(() => Math.max(0, position.y));
  const offset = computed(() => distance.value / scale.value);
  const carriedOffset = shallowRef(0);
  const totalOffset = computed(() => offset.value + carriedOffset.value);
  const scrollFromEdge = shallowRef(0);
  // 触摸或回弹尚未结束时，原生滚动可能已经填上一部分露出的空白。
  const exposedOffset = computed(() => Math.max(0, totalOffset.value - scrollFromEdge.value));
  const feedback = createFeedback();

  function createFeedback() {
    // 刷新阈值按屏幕上实际露出的空白计算，缩放和原生滚动都会改变它。
    const ready = computed(
      () =>
        indicator.value === "refresh" &&
        dragging.value &&
        scrollFromEdge.value <= 1 &&
        exposedOffset.value * scale.value >= triggerDistance,
    );
    const needsMore = computed(() => bounceAtLoadingEdge.value && (dragging.value || carriedOffset.value > 0));
    const revealOffset = computed(() => Math.min(maxDistance / scale.value, exposedOffset.value));
    const refreshOffset = computed(() =>
      !bottom && (indicator.value === "refresh" || (indicatorEnabled.value && carriedOffset.value))
        ? revealOffset.value
        : 0,
    );
    const limitOffset = computed(() =>
      bottom && indicatorEnabled.value && (indicator.value === "limit" || carriedOffset.value) ? revealOffset.value : 0,
    );
    return { totalOffset, carriedOffset, ready, refreshOffset, limitOffset, needsMore };
  }

  function edgeDistance(element: HTMLElement): number {
    return bottom ? element.scrollHeight - element.clientHeight - element.scrollTop : element.scrollTop;
  }

  function atEdge(element: HTMLElement, viewport: VisualViewport | null): boolean {
    return isAtEdge(element, viewport, bottom, edgeDistance);
  }

  function leaveEdge(current: Pull, edgeMoved = false): void {
    current.edge = undefined;
    if (current.rawOffset === undefined && !current.holdingSpring) {
      return;
    }
    current.rawOffset = undefined;
    current.holdingSpring = false;
    dragging.value = false;
    if (!edgeMoved) {
      position.y = 0;
      return;
    }
    indicator.value = undefined;
    settle(0);
  }

  function mergeCarriedOffset(): void {
    position.y += carriedOffset.value * scale.value;
    carriedOffset.value = 0;
  }

  function settleCarriedOffset(velocity: number): void {
    mergeCarriedOffset();
    indicator.value = indicatorEnabled.value ? edgeIndicator : undefined;
    settle(0, velocity);
  }

  function resetStretch(): void {
    carriedOffset.value = 0;
    stopMotion();
    position.y = 0;
  }

  function rebound(speed: number, impactAge = 0): void {
    if (!playRebound(speed, impactAge)) {
      return;
    }
    indicator.value = undefined;
    scale.value = 1;
  }

  function paintPull(current: Pull, raw: number, elapsed: number): void {
    const next = applyEdgeResistance(raw, maxDistance);
    current.velocity = Math.max(-600, Math.min(600, ((next - distance.value) * 1000) / elapsed));
    position.y = next;
  }

  function beginPull(current: Pull): void {
    stopMotion();
    // 手指重新抓住正在回弹的边缘时，从当前拉伸位置继续。
    const stretch = offset.value * current.scale;
    const rest = Math.min(stretch, maxDistance - 1);
    carriedOffset.value += (stretch - rest) / current.scale;
    position.y = rest;
    current.rawOffset = removeEdgeResistance(rest, maxDistance);
    current.holdingSpring = false;
    scale.value = current.scale;
    indicator.value = indicatorEnabled.value ? edgeIndicator : undefined;
    dragging.value = true;
  }

  function reversePull(current: Pull, element: HTMLElement, event: TouchEvent, travel: number, elapsed: number): void {
    const stretch = distance.value + carriedOffset.value * current.scale;
    const remaining = stretch + travel;
    const controlsScroll = indicator.value && event.cancelable && current.scale <= 1.01;
    if (controlsScroll) {
      event.preventDefault();
    }
    if (remaining <= 0) {
      carriedOffset.value = 0;
      leaveEdge(current);
      if (controlsScroll) {
        // 空白完全收起后，只把本次手势剩余的位移交给正文滚动。
        element.scrollTo({ top: element.scrollTop + direction * (-remaining / current.scale), behavior: "instant" });
        current.lastEdgeDistance = Math.max(0, edgeDistance(element));
        current.nativeScroll = true;
      }
      return;
    }

    // 先按屏幕像素逐步收回可见拉伸，再重新计算阻尼曲线的起始位置。
    const next = Math.max(0, distance.value + travel);
    carriedOffset.value = Math.max(0, remaining - next) / current.scale;
    position.y = next;
    current.rawOffset = removeEdgeResistance(next, maxDistance);
    if (current.edge) {
      current.edge.y = current.lastFingerY - direction * touchSlop;
    }
    current.velocity = Math.max(-600, (travel * 1000) / elapsed);
  }

  return {
    feedback,
    bottom,
    direction,
    blocked,
    dragging,
    indicator,
    distance,
    scrollFromEdge,
    settle,
    stopMotion,
    resetStretch,
    edgeDistance,
    atEdge,
    leaveEdge,
    mergeCarriedOffset,
    settleCarriedOffset,
    rebound,
    paintPull,
    beginPull,
    reversePull,
  };
}
