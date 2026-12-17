/**
 * 用于定位一个可见卡片的地址、分组和视口偏移。
 */
export interface GalleryScrollAnchor {
  /**
   * 主动返回详情时短暂强调目标缩略图。
   */
  highlight?: boolean;
  /**
   * 指向这条记录对应的站内地址。
   */
  href: string;
  /**
   * 锚点卡片所属的虚拟列表分组。
   */
  group: string;
  /**
   * 锚点相对于滚动视口顶端的像素距离。
   */
  offset: number;
}

/**
 * 离开列表时记录的滚动高度及可选卡片锚点。
 */
export interface GalleryScrollPosition {
  /**
   * 容器记录的纵向滚动位置，单位为像素。
   */
  scrollTop: number;
  /**
   * 恢复位置时要对齐的画廊卡片或阅读页。
   */
  anchor?: GalleryScrollAnchor;
}

/**
 * 布局变化前的卡片锚点和校正后的滚动位置。
 */
export interface GalleryResizePosition {
  /**
   * 恢复位置时要对齐的画廊卡片或阅读页。
   */
  anchor: GalleryScrollAnchor;
  /**
   * 容器记录的纵向滚动位置，单位为像素。
   */
  scrollTop?: number;
}
