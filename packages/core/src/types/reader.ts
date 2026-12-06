import type { PageLinks } from "./site";

/**
 * 阅读器中的一张正文图片及其来源。
 */
export interface ReaderFrame {
  /**
   * 指向这条记录对应的站内地址。
   */
  href: string;
  /**
   * 图片资源地址。
   */
  image: string;
  /**
   * 正文图加载失败时，重新取当前页图片使用的地址。
   */
  reloadHref?: string;
  /**
   * 站点提供的原始分辨率图片入口。
   */
  originalHref?: string;
  /**
   * 用户点了重试图片或加载原图，先使用这次选定的图源。
   */
  recovering?: boolean;
  /**
   * 宽度，单位为像素。
   */
  width?: number;
  /**
   * 高度，单位为像素。
   */
  height?: number;
  /**
   * 从 1 开始的正文页码。
   */
  index: number;
}

/**
 * 阅读页返回的图片、页码和相邻内容的信息。
 */
export interface ReaderPage extends PageLinks {
  /**
   * 区分页面类型或要执行的操作。
   */
  kind: "reader";
  /**
   * 界面显示的标题。
   */
  title: string;
  /**
   * 图片资源地址。
   */
  image: string;
  /**
   * 宽度，单位为像素。
   */
  width?: number;
  /**
   * 高度，单位为像素。
   */
  height?: number;
  /**
   * 从 1 开始的正文页码。
   */
  index: number;
  /**
   * 站点报告的正文总页数，未知时为零。
   */
  total: number;
  /**
   * 对应的画廊信息或返回详情页的地址。
   */
  gallery?: string;
  /**
   * 可直接打开的第一页地址。
   */
  first?: string;
  /**
   * 当前已经加载的正文帧。
   */
  frames?: ReaderFrame[];
}
