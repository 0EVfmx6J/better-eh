import type { ReaderFrame, ReaderPage, ReadingGallery } from "@better-eh/core";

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

/**
 * 在站点没有返回多帧时，用当前阅读页生成一帧。
 *
 * @param page 站点解析后的当前阅读页。
 * @param href 当前阅读页或记录对应的站内地址。
 * @return 用当前阅读页的图片和地址构建的正文帧。
 */
export function readerFrame(page: ReaderPage, href: string): ReaderFrame {
  return {
    href,
    image: page.image,
    width: page.width,
    height: page.height,
    index: page.index,
  };
}

/**
 * 读取当前已加载的帧，缺省时用当前阅读页构建一帧。
 *
 * @param page 站点解析后的当前阅读页。
 * @param href 当前阅读页或记录对应的站内地址。
 * @return 当前页面已经包含的帧，缺省时返回单帧。
 */
export function readerPageFrames(page: ReaderPage, href: string): ReaderFrame[] {
  return page.frames ?? [readerFrame(page, href)];
}

/**
 * 根据总页数和原站链接判断正文还有没有下一页。
 *
 * @param page 站点解析后的当前阅读页。
 * @return 阅读器还有后续正文图可以加载时返回真。
 */
export function readerHasNext(page: ReaderPage): boolean {
  const last = page.frames?.at(-1)?.index ?? page.index;
  return Boolean(page.next && (!page.total || last < page.total));
}

/**
 * 返回当前已加载的第一张正文图的页码。
 *
 * @param page 站点解析后的当前阅读页。
 * @return 当前已加载的第一帧的页码。
 */
export function firstReaderIndex(page: ReaderPage): number {
  return page.frames?.[0]?.index ?? page.index;
}

/**
 * 补上阅读队列已知的画廊标题和页数，供跨章浏览使用。
 *
 * @param page 站点解析后的当前阅读页。
 * @param gallery 用于生成链接或补齐阅读记录的画廊。
 * @return 结合本地记录补全标题和页数的阅读页。
 */
export function queuedReaderPage(page: ReaderPage, gallery: ReadingGallery | undefined): ReaderPage {
  return gallery ? { ...page, gallery: page.gallery ?? gallery.href, total: page.total || gallery.pages } : page;
}
