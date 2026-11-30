import type { NativeCrossing, Pull } from "./types/scroll-edge-momentum";

const momentumGap = 120;
const firstMomentumGap = 250;

interface MomentumOptions {
  /**
   * 滚动边缘的方向系数，顶端取 1、底端取 -1。
   */
  direction: number;
  /**
   * 取得仍在进行的触摸手势，以便切换采样策略。
   */
  getPull: () => Pull | undefined;
  /**
   * 此时是否禁止触边反馈。
   */
  blocked: () => boolean;
  /**
   * 判断滚动容器和缩放后的视口是否抵达同一边缘。
   */
  atEdge: (element: HTMLElement, viewport: VisualViewport | null) => boolean;
  /**
   * 测量可滚动位置离当前边缘的距离。
   */
  edgeDistance: (element: HTMLElement) => number;
  /**
   * 从原生滚动切入手指拉伸时传递尚未消费的位移。
   */
  enterNativeEdge: (current: Pull, crossing: NativeCrossing, viewport: VisualViewport | null, elapsed: number) => void;
  /**
   * 从采样速度和触边时刻发起回弹。
   */
  rebound: (speed: number, impactAge?: number) => void;
}

/**
 * 追踪原生滚动的速度，让触边动画沿用手指或惯性滚动的最后速度。
 *
 * @param options 构造时所需的选项，字段含义见对应类型。
 * @return 设置、更新和清除原生滚动惯性记录的方法。
 */
export function createEdgeMomentum(options: MomentumOptions) {
  const { direction } = options;
  let momentum:
    | {
        /**
         * 顶端加载状态或测得的滚动位置。
         */
        top: number;
        /**
         * 这次采样的事件时间戳，单位为毫秒。
         */
        time: number;
        /**
         * 采样时滚动的速度，单位为像素每秒。
         */
        speed: number;
        /**
         * 可直接打开的第一页地址。
         */
        first: boolean;
      }
    | undefined;

  function track(element: HTMLElement, event: Event) {
    const { getPull, blocked, atEdge, edgeDistance, enterNativeEdge, rebound } = options;
    const top = element.scrollTop;
    const current = getPull();
    const previous = current?.nativeSample ?? momentum;
    if (!previous) {
      return;
    }
    const elapsed = event.timeStamp - previous.time;
    const advance = direction * (previous.top - top);
    const viewport = window.visualViewport;
    if (current) {
      if (!current.nativeScroll || current.rawOffset !== undefined || !advance) {
        return;
      }
      const boundary = atEdge(element, viewport);
      let speed: number | undefined;
      if (advance > 0 && elapsed <= momentumGap) {
        speed = (boundary && previous.speed) || (advance * 1000) / Math.max(8, elapsed);
      }
      current.nativeSample = { top, time: event.timeStamp, speed };
      if (advance > 0 && boundary && !blocked() && current.crossing && current.scale <= 1.01) {
        enterNativeEdge(current, current.crossing, viewport, Math.max(8, elapsed));
      }
      return;
    }
    const fling = momentum;
    if (!fling) {
      return;
    }
    // WebKit 的第一帧惯性滚动事件可能较晚到达。
    const gap = fling.first ? firstMomentumGap : momentumGap;
    if (blocked() || elapsed > gap || advance < 0 || (viewport?.scale ?? 1) > 1.01) {
      momentum = undefined;
      return;
    }
    // 同一段惯性滚动中，浏览器可能重复报告相同位置。
    if (atEdge(element, viewport) && advance > 0) {
      momentum = undefined;
      // 最后一帧的位置已经被边缘截断，用上一帧速度和触边后的剩余时间计算回弹。
      const distanceToEdge = advance + Math.min(0, edgeDistance(element));
      const impactAge = fling.first ? 0 : Math.max(0, elapsed - (distanceToEdge * 1000) / fling.speed);
      rebound(fling.speed, impactAge);
    } else {
      if (!advance) {
        return;
      }
      const speed = (advance * 1000) / Math.max(8, elapsed);
      momentum = { top, time: event.timeStamp, speed, first: false };
    }
  }

  function clear() {
    momentum = undefined;
  }

  function finishScroll() {
    // WebKit 可能先发出拖动阶段的 scrollend，再报告惯性滚动的第一帧。
    if (!momentum?.first) {
      clear();
    }
  }

  function begin(top: number, time: number, speed: number) {
    momentum = { top, time, speed, first: true };
  }

  return { track, clear, finishScroll, begin };
}
