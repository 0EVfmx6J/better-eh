import type { ReaderFrame, ReaderPage } from "@better-eh/core";

/**
 * 阅读队列中已定位到章节的正文帧。
 */
export interface ChapterFrame extends ReaderFrame {
  /**
   * 章节在当前阅读队列中的索引，从零开始。
   */
  chapter: number;
}

/**
 * 阅读队列里已加载的一个章节及其正文数据。
 */
export interface ReaderSection {
  /**
   * 章节在当前阅读队列中的索引，从零开始。
   */
  chapter: number;
  /**
   * 用于读取或恢复该记录的页面地址。
   */
  url: string;
  /**
   * 解析后的页面数据。
   */
  page: ReaderPage;
}

/**
 * 描述离开时读到哪一页、哪一段和已知的图片尺寸。
 */
export interface ReaderHistoryAnchor {
  /**
   * 章节在当前阅读队列中的索引，从零开始。
   */
  chapter: number;
  /**
   * 从 1 开始的正文页码。
   */
  index: number;
  /**
   * 指向这条记录对应的站内地址。
   */
  href: string;
  /**
   * 离开阅读页时滚动容器是否在起点。
   */
  atStart: boolean;
  /**
   * 阅读基准线在当前图片高度中的相对位置。
   */
  progress?: number;
  /**
   * 此前测量过的图像尺寸，恢复时用于提前计算布局。
   */
  imageSizes: ReadonlyMap<
    string,
    {
      /**
       * 宽度，单位为像素。
       */
      width: number;
      /**
       * 高度，单位为像素。
       */
      height: number;
    }
  >;
}
