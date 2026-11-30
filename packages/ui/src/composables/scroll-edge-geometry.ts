const resistance = 0.55;

/**
 * 手指至少移动这么多屏幕像素后，才判断是否开始拉动滚动边缘。
 */
export const touchSlop = 6;

/**
 * 判断触点所在区域是否应交给阅读器处理滚动。
 *
 * @param target 手势事件触发的元素，可能为空。
 * @param element 要读取或检查的 DOM 元素。
 * @return 该触点可以由阅读器处理时返回真。
 */
export function acceptsTarget(target: EventTarget | null, element: HTMLElement): boolean {
  if (!(target instanceof Element)) {
    return true;
  }
  if (target.closest("dialog") !== element.closest("dialog")) {
    return false;
  }
  if (target.closest("select, textarea, [contenteditable], .site-sidebar, .tag-suggestions")) {
    return false;
  }
  const input = target.closest("input");
  return !input || input.matches(".card-selector input[type='checkbox']");
}

/**
 * 将拉动距离换算为带阻尼的界面位移。
 *
 * @param raw 施加阻尼前的拉动距离。
 * @param maxDistance 允许的最大拉伸位移。
 * @return 经过阻尼后实际显示的拉伸位移。
 */
export function damp(raw: number, maxDistance: number): number {
  const resisted = Math.max(0, raw) * resistance;
  return (maxDistance * resisted) / (maxDistance + resisted);
}

/**
 * 从当前界面位移反算拉动距离，用于重新抓住回弹中的边缘。
 *
 * @param displacement 已经显示出来的拉伸位移。
 * @param maxDistance 允许的最大拉伸位移。
 * @return 与当前拉伸位移对应的原始手势距离。
 */
export function undamp(displacement: number, maxDistance: number): number {
  return (displacement * maxDistance) / (resistance * (maxDistance - displacement));
}

/**
 * 选择要接管的滚动边缘。只有顶部支持下拉刷新。
 */
export type PullEdgeOptions =
  | {
      /**
       * 当前监听的是滚动容器的哪一端。
       */
      edge: "top";
      /**
       * 请求刷新当前可见的内容。
       *
       * @return 内容刷新完成时结束的 Promise。
       * @throws 刷新操作失败时向调用者传递错误。
       */
      refresh: () => Promise<void>;
    }
  | {
      /**
       * 当前监听的是滚动容器的哪一端。
       */
      edge: "bottom";
    };

/**
 * 判断滚动容器和缩放后的视口是否已经到达同一边缘。
 *
 * @param element 要读取或检查的 DOM 元素。
 * @param viewport 当前滚动容器或用于换算触点的可视视口。
 * @param bottom 为真时检查底端，否则检查顶端。
 * @param edgeDistance 根据容器尺寸计算当前离边缘还有多远。
 * @return 容器和可视视口在指定边缘对齐时返回真。
 */
export function isAtEdge(
  element: HTMLElement,
  viewport: VisualViewport | null,
  bottom: boolean,
  edgeDistance: (element: HTMLElement) => number,
): boolean {
  if (edgeDistance(element) > 1) {
    return false;
  }
  // 容器滚到边缘时，缩放过的视口本身可能还有平移空间。
  if (!bottom) {
    return (viewport?.offsetTop ?? 0) <= 1;
  }
  return (
    !viewport ||
    viewport.scale <= 1.01 ||
    viewport.offsetTop + viewport.height >= element.getBoundingClientRect().bottom - 1
  );
}
