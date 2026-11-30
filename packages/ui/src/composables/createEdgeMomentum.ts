interface ScrollSample {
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
  speed?: number;
}

/**
 * 手指越过原生滚动边缘时的位置和未被消费的位移。
 */
export interface NativeCrossing {
  /**
   * 图片裁切或触点位置的横向坐标。
   */
  x: number;
  /**
   * 图片裁切或触点位置的纵向坐标。
   */
  y: number;
  /**
   * 这次手指位移中超过原生滚动范围的部分。
   */
  excess: number;
}

/**
 * 一次触摸从开始到松手期间的跟踪数据。
 */
export interface Pull {
  /**
   * 用来一次性移除本轮触摸监听的控制器。
   */
  listeners: AbortController;
  /**
   * 站点或当前导航提供的稳定标识，用来匹配同一条记录。
   */
  id: number;
  /**
   * 手指按下时的原点，供手势方向判断使用。
   */
  start: {
    /**
     * 图片裁切或触点位置的横向坐标。
     */
    x: number;
    /**
     * 图片裁切或触点位置的纵向坐标。
     */
    y: number;
  };
  /**
   * 手势开始时滚动容器的纵向位置。
   */
  startScrollTop: number;
  /**
   * 手指移动是否已经被识别为垂直手势。
   */
  vertical?: boolean;
  /**
   * 手势开始时的视口缩放倍率。
   */
  scale: number;
  /**
   * 手指开始拉动边缘时的位置和当时的视口偏移。
   */
  edge?: {
    /**
     * 图片裁切或触点位置的横向坐标。
     */
    x: number;
    /**
     * 图片裁切或触点位置的纵向坐标。
     */
    y: number;
    /**
     * 建立边缘锚点时缩放视口的左偏移。
     */
    viewportLeft: number;
  };
  /**
   * 这次手势是否先交给了原生滚动。
   */
  nativeScroll: boolean;
  /**
   * 最近一次从原生滚动事件采样的位置和速度。
   */
  nativeSample: ScrollSample;
  /**
   * 触摸刚越过原生滚动边缘时等待接管的数据。
   */
  crossing?: NativeCrossing;
  /**
   * 转换阻尼前使用的手指偏移，未接管时为空。
   */
  rawOffset?: number;
  /**
   * 是否正在把边缘拉伸交回新加载出的滚动内容。
   */
  loadingHandoff?: boolean;
  /**
   * 加载前用来保持屏幕位置的页面元素。
   */
  layoutAnchor?: HTMLElement;
  /**
   * 用户是否抓住了尚未回弹完成的边缘。
   */
  holdingSpring: boolean;
  /**
   * 上一帧触点的纵坐标。
   */
  lastFingerY: number;
  /**
   * 上次采样时内容离滚动边缘的距离。
   */
  lastEdgeDistance: number;
  /**
   * 这次采样的事件时间戳，单位为毫秒。
   */
  time: number;
  /**
   * 手指或拉伸在上一帧的速度，单位为像素每秒。
   */
  velocity: number;
}

/**
 * 把触点换算为屏幕坐标，页面缩放时也使用同一坐标系。
 *
 * @param touch 当前正在跟踪的手指触点。
 * @param scale 该手势开始时的页面缩放倍率。
 * @param viewport 当前滚动容器或用于换算触点的可视视口。
 * @return 换算到屏幕坐标系中的横、纵坐标。
 */
export function fingerPosition(touch: Touch, scale: number, viewport: VisualViewport | null) {
  if (!viewport || scale <= 1.01) {
    return { x: touch.clientX, y: touch.clientY };
  }
  // 缩放视口在移动时，仍按手指在屏幕上的位置采样。
  return { x: (touch.pageX - viewport.pageLeft) * scale, y: (touch.pageY - viewport.pageTop) * scale };
}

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
