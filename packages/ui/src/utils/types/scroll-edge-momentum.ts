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
