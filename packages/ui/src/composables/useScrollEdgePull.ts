import { useEventListener } from "@vueuse/core";
import { computed, onScopeDispose, shallowRef, watch, type Ref } from "vue";
import { acceptsTarget, damp, isAtEdge, undamp, type PullEdgeOptions } from "./scroll-edge-geometry";
import { createEdgeMomentum, fingerPosition, type NativeCrossing, type Pull } from "./scroll-edge-momentum";
import { useScrollEdgeMotion } from "./useScrollEdgeMotion";

const triggerDistance = 56;
const holdDistance = 52;
const maxDistance = 150;
const slop = 6;

/**
 * 接管单侧滚动边缘的手势、回弹和加载交接。
 *
 * @param surface 接收滚动和触摸事件的容器。
 * @param indicatorEnabled 当前是否允许显示这一端的刷新或结束提示。
 * @param bounceAtLoadingEdge 需要继续加载内容时是否启用边缘反馈。
 * @param reducedMotion 系统是否要求减少动画。
 * @param options 构造时所需的选项，字段含义见对应类型。
 * @return 当前边缘位移、提示状态和加载交接用的方法。
 */
export function useScrollEdgePull(
  surface: Readonly<Ref<HTMLElement | null>>,
  indicatorEnabled: Readonly<Ref<boolean>>,
  bounceAtLoadingEdge: Readonly<Ref<boolean>>,
  reducedMotion: Readonly<Ref<boolean>>,
  options: PullEdgeOptions,
) {
  const bottom = options.edge === "bottom";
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
  // 刷新阈值按屏幕上实际露出的空白计算，缩放和原生滚动都会改变它。
  const ready = computed(
    () =>
      indicator.value === "refresh" &&
      dragging.value &&
      scrollFromEdge.value <= 1 &&
      exposedOffset.value * scale.value >= triggerDistance,
  );
  const needsMore = computed(() => bounceAtLoadingEdge.value && (dragging.value || carriedOffset.value > 0));
  let pull: Pull | undefined;
  const momentum = createEdgeMomentum({
    direction,
    getPull: () => pull,
    blocked: () => blocked.value,
    atEdge,
    edgeDistance,
    enterNativeEdge,
    rebound,
  });

  function edgeDistance(element: HTMLElement): number {
    return bottom ? element.scrollHeight - element.clientHeight - element.scrollTop : element.scrollTop;
  }

  function atEdge(element: HTMLElement, viewport: VisualViewport | null): boolean {
    return isAtEdge(element, viewport, bottom, edgeDistance);
  }

  function viewportAtEdge(current: Pull, viewport: VisualViewport | null): boolean {
    const element = surface.value;
    return (
      !!element &&
      atEdge(element, viewport) &&
      (!current.edge || Math.abs((viewport?.offsetLeft ?? 0) - current.edge.viewportLeft) * current.scale <= slop) &&
      Math.abs((viewport?.scale ?? 1) - current.scale) <= 0.01
    );
  }

  function detach(): Pull | undefined {
    const current = pull;
    current?.listeners.abort();
    pull = undefined;
    dragging.value = false;
    return current;
  }

  function cancel(): void {
    momentum.clear();
    const current = detach();
    if (current && !releaseCarriedOffset(0) && (current.rawOffset !== undefined || current.holdingSpring)) {
      settle(0);
    }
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

  function absorbOffset(element: HTMLElement, pixels: number): void {
    const before = element.scrollTop;
    element.scrollTo({ top: before - direction * pixels, behavior: "instant" });
    scrollFromEdge.value = Math.max(0, edgeDistance(element));
    const remaining = pixels + direction * (element.scrollTop - before);
    // 新加载出的可滚动范围不够长时，先保留无法交给原生滚动的那段位移。
    carriedOffset.value = remaining > 1 ? remaining : 0;
  }

  function mergeCarriedOffset(): void {
    position.y += carriedOffset.value * scale.value;
    carriedOffset.value = 0;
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
    mergeCarriedOffset();
    indicator.value = indicatorEnabled.value ? edgeIndicator : undefined;
    settle(0, velocity);
    return true;
  }

  function captureLoad() {
    const current = pull;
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
        if (pull !== current || surface.value !== element) {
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

  function rebound(speed: number, impactAge = 0): void {
    if (!playRebound(speed, impactAge)) {
      return;
    }
    indicator.value = undefined;
    scale.value = 1;
  }

  function paintPull(current: Pull, raw: number, elapsed: number): void {
    const next = damp(raw, maxDistance);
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
    current.rawOffset = undamp(rest, maxDistance);
    current.holdingSpring = false;
    scale.value = current.scale;
    indicator.value = indicatorEnabled.value ? edgeIndicator : undefined;
    dragging.value = true;
  }

  function enterNativeEdge(
    current: Pull,
    crossing: NativeCrossing,
    viewport: VisualViewport | null,
    elapsed: number,
  ): void {
    current.crossing = undefined;
    current.lastEdgeDistance = 0;
    // 原生滚动阶段已经超过手势识别阈值，接管时无需再等一次。
    current.edge = {
      x: crossing.x,
      y: crossing.y - direction * (crossing.excess + slop),
      viewportLeft: viewport?.offsetLeft ?? 0,
    };
    if (crossing.excess > 0) {
      beginPull(current);
      paintPull(current, (current.rawOffset ?? 0) + crossing.excess, elapsed);
    }
  }

  function trackMomentum(event: Event): void {
    const element = surface.value;
    if (!element) {
      return;
    }
    if (!bottom || totalOffset.value) {
      scrollFromEdge.value = Math.max(0, edgeDistance(element));
    }
    momentum.track(element, event);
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
    current.rawOffset = undamp(next, maxDistance);
    if (current.edge) {
      current.edge.y = current.lastFingerY - direction * slop;
    }
    current.velocity = Math.max(-600, (travel * 1000) / elapsed);
  }

  function recognizeVerticalPull(
    current: Pull,
    finger: {
      /**
       * 图片裁切或触点位置的横向坐标。
       */
      x: number;
      /**
       * 图片裁切或触点位置的纵向坐标。
       */
      y: number;
    },
  ): boolean {
    if (current.vertical) {
      return true;
    }
    const dx = Math.abs(finger.x - current.start.x);
    const dy = Math.abs(finger.y - current.start.y);
    if (Math.max(dx, dy) < slop) {
      return false;
    }
    if (dx >= dy) {
      cancel();
      return false;
    }
    current.vertical = true;
    return true;
  }

  function reachPullEdge(
    current: Pull,
    finger: {
      /**
       * 图片裁切或触点位置的横向坐标。
       */
      x: number;
      /**
       * 图片裁切或触点位置的纵向坐标。
       */
      y: number;
    },
    viewport: VisualViewport | null,
    travel: number,
    elapsed: number,
    previousEdgeDistance: number,
  ): boolean {
    if (!viewportAtEdge(current, viewport)) {
      leaveEdge(current, true);
      if (current.scale <= 1.01) {
        current.nativeScroll = true;
        // touchmove 可能比原生滚动真正到达边缘早一帧。
        current.crossing =
          travel > 0
            ? { ...finger, excess: Math.max(0, travel - current.lastEdgeDistance * current.scale) }
            : undefined;
      }
      return false;
    }
    if (!current.edge) {
      if (travel <= 0) {
        return false;
      }
      if (current.nativeScroll && current.scale <= 1.01) {
        const excess = current.crossing
          ? current.crossing.excess + travel
          : Math.max(0, travel - previousEdgeDistance * current.scale);
        enterNativeEdge(current, { ...finger, excess }, viewport, elapsed);
        return false;
      }
      // 只把原生滚动没能消耗掉的位移带入边缘拉伸。
      const overshoot = current.scale <= 1.01 ? Math.max(0, travel - previousEdgeDistance) : 0;
      current.edge = { x: finger.x, y: finger.y - direction * overshoot, viewportLeft: viewport?.offsetLeft ?? 0 };
    }
    return true;
  }

  function sampleTouch(current: Pull, element: HTMLElement, y: number, travel: number, time: number): number {
    if (travel && !totalOffset.value) {
      current.loadingHandoff = false;
      current.layoutAnchor = undefined;
    }
    const elapsed = Math.max(8, time - current.time);
    current.velocity = (travel * 1000) / elapsed;
    current.lastFingerY = y;
    current.lastEdgeDistance = Math.max(0, edgeDistance(element));
    scrollFromEdge.value = current.lastEdgeDistance;
    current.time = time;
    return elapsed;
  }

  function move(event: TouchEvent): void {
    const current = pull;
    if (!current) {
      return;
    }
    const element = surface.value;
    const viewport = window.visualViewport;
    const touch = event.touches[0];
    if (
      !element ||
      !touch ||
      event.touches.length !== 1 ||
      touch.identifier !== current.id ||
      blocked.value ||
      Math.abs((viewport?.scale ?? 1) - current.scale) > 0.01
    ) {
      cancel();
      return;
    }

    const finger = fingerPosition(touch, current.scale, viewport);
    if (!recognizeVerticalPull(current, finger)) {
      return;
    }

    const previousEdgeDistance = current.lastEdgeDistance;
    const travel = direction * (finger.y - current.lastFingerY);
    const elapsed = sampleTouch(current, element, finger.y, travel, event.timeStamp);

    if (!reachPullEdge(current, finger, viewport, travel, elapsed, previousEdgeDistance) || !current.edge) {
      return;
    }

    if (travel < 0 && current.rawOffset !== undefined) {
      reversePull(current, element, event, travel, elapsed);
      return;
    }
    const dy = direction * (finger.y - current.edge.y);
    if (travel < 0 && (current.rawOffset ?? 0) + dy <= slop) {
      leaveEdge(current);
      return;
    }
    if (current.rawOffset === undefined) {
      const dx = Math.abs(finger.x - current.edge.x);
      if (dy <= slop || (!current.nativeScroll && dy <= dx)) {
        return;
      }
      beginPull(current);
    }

    // 加载扩展了滚动范围后，立即把尚未用完的手势交还给原生滚动。
    if (indicator.value && event.cancelable && current.scale <= 1.01) {
      event.preventDefault();
    }
    paintPull(current, (current.rawOffset ?? 0) + dy - slop, elapsed);
  }

  function start(event: TouchEvent): void {
    cancel();
    const element = surface.value;
    const touch = event.touches[0];
    const target = event.target;
    if (blocked.value || !element || !touch || event.touches.length !== 1 || !acceptsTarget(target, element)) {
      return;
    }
    const viewport = window.visualViewport;
    const zoom = viewport?.scale ?? 1;
    const atBoundary = atEdge(element, viewport);
    const holdingSpring = atBoundary && distance.value > 0;
    if (holdingSpring) {
      stopMotion();
    }
    const start = fingerPosition(touch, zoom, viewport);
    const listeners = new AbortController();
    const top = element.scrollTop;
    scrollFromEdge.value = Math.max(0, edgeDistance(element));
    pull = {
      listeners,
      id: touch.identifier,
      start,
      startScrollTop: top,
      scale: zoom,
      holdingSpring,
      edge: atBoundary ? { ...start, viewportLeft: viewport?.offsetLeft ?? 0 } : undefined,
      nativeScroll: !atBoundary && zoom <= 1.01,
      nativeSample: { top, time: event.timeStamp },
      lastFingerY: start.y,
      lastEdgeDistance: Math.max(0, edgeDistance(element)),
      time: event.timeStamp,
      velocity: 0,
    };
    // 手指下面的虚拟行可能被卸载，但触摸事件仍会送到原本的元素。
    const source = target ?? element;
    const { signal } = listeners;
    const onMove: EventListener = (event) => move(event as TouchEvent);
    const onEnd: EventListener = (event) => void end(event as TouchEvent);
    source.addEventListener("touchmove", onMove, { capture: true, passive: false, signal });
    source.addEventListener("touchend", onEnd, { passive: true, signal });
    source.addEventListener("touchcancel", onEnd, { passive: true, signal });
  }

  function releaseNativeMomentum(current: Pull, event: TouchEvent, velocity: number, cancelled: boolean): void {
    const element = surface.value;
    const sample = current.nativeSample;
    const nativeSpeed = event.timeStamp - sample.time <= 80 ? sample.speed : undefined;
    const speed = nativeSpeed ?? velocity;
    if (
      current.nativeScroll &&
      !blocked.value &&
      element &&
      !reducedMotion.value &&
      velocity >= 0 &&
      speed > 0 &&
      !event.touches.length
    ) {
      const top = element.scrollTop;
      if (!cancelled || nativeSpeed !== undefined || direction * (current.startScrollTop - top) > 1) {
        if (atEdge(element, window.visualViewport)) {
          rebound(speed);
        } else {
          momentum.begin(top, event.timeStamp, speed);
        }
      }
    }
  }

  async function end(event: TouchEvent): Promise<void> {
    // 松手才确认刷新。先记下释放前的状态，因为解除监听会清掉拖动标记。
    const readyToRefresh = ready.value;
    const current = detach();
    if (!current) {
      return;
    }
    const cancelled = event.type === "touchcancel";
    const velocity = event.timeStamp - current.time < 80 ? current.velocity : 0;
    if (
      options.edge === "top" &&
      !cancelled &&
      readyToRefresh &&
      event.touches.length === 0 &&
      indicatorEnabled.value &&
      viewportAtEdge(current, window.visualViewport)
    ) {
      mergeCarriedOffset();
      settle(holdDistance, velocity);
      try {
        await options.refresh();
      } finally {
        settle(0);
      }
      return;
    }
    if (releaseCarriedOffset(velocity)) {
      return;
    }
    if (current.holdingSpring) {
      settle(0);
      return;
    }
    if (current.rawOffset === undefined) {
      releaseNativeMomentum(current, event, velocity, cancelled);
      return;
    }
    settle(0, velocity);
  }

  function reconcileEdge(): void {
    const current = pull;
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

  function observePull() {
    const target = computed(() => (bottom && blocked.value ? null : surface.value));
    useEventListener(target, "touchstart", start, { passive: true });
    useEventListener(target, "scroll", trackMomentum, { passive: true });
    useEventListener(target, ["pointerdown", "wheel", "keydown"], momentum.clear, {
      passive: true,
    });
    useEventListener(target, "scrollend", momentum.finishScroll, { passive: true });
    watch(blocked, (value) => {
      if (!value) {
        return;
      }
      cancel();
      if (bottom) {
        carriedOffset.value = 0;
        stopMotion();
        position.y = 0;
      }
    });
    onScopeDispose(detach);
  }

  observePull();
  const revealOffset = computed(() => Math.min(maxDistance / scale.value, exposedOffset.value));
  const refreshOffset = computed(() =>
    !bottom && (indicator.value === "refresh" || (indicatorEnabled.value && carriedOffset.value))
      ? revealOffset.value
      : 0,
  );
  const limitOffset = computed(() =>
    bottom && indicatorEnabled.value && (indicator.value === "limit" || carriedOffset.value) ? revealOffset.value : 0,
  );
  return { totalOffset, carriedOffset, ready, refreshOffset, limitOffset, needsMore, reconcileEdge, captureLoad };
}
