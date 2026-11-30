import type { ReaderFrame, ReaderPage, ReadingGallery } from "@better-eh/core";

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
