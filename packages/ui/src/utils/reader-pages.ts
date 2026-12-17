import type { PageLoader, GalleryPage, ReaderPage, ReadingGallery, SiteAdapter } from "@better-eh/core";
import { t } from "../i18n";
import { firstReaderIndex } from "./reader-frames";
import type { Page } from "./types/navigation-history";

/**
 * 从画廊缩略图和站点阅读链接定位指定页与章节边界。
 *
 * @param adapter 当前站点使用的适配器。
 * @param loader 负责加载、解析和缓存站点页面的对象。
 * @param readerGalleryUrl 从阅读页解析所属画廊地址的回调。
 * @return 定位指定页、读取缩略图和寻找章节边界的方法。
 */
export function createReaderPageResolver(
  adapter: SiteAdapter,
  loader: Pick<PageLoader, "load">,
  readerGalleryUrl: (current: ReaderPage) => string | undefined,
) {
  async function firstReaderPage(
    entry: {
      /**
       * 用于读取或恢复该记录的页面地址。
       */
      url: string;
      /**
       * 解析后的页面数据。
       */
      page: Page;
    },
    signal: AbortSignal,
  ) {
    const gallery = entry.page.kind === "gallery" ? entry.page : undefined;
    const first =
      gallery &&
      (adapter.readerPageUrl?.(new URL(gallery.href), 1) ??
        gallery.thumbnails.find((thumbnail) => thumbnail.index === 1)?.href);
    const result = first ? await loader.load(first, signal) : entry;
    if (result.page.kind !== "reader" || result.page.index !== 1) {
      throw new Error(t("reader.progress.missing", { page: 1 }));
    }
    return { url: result.url, page: result.page };
  }

  async function readerTargetUrl(current: ReaderPage, index: number, signal: AbortSignal): Promise<string> {
    const first = firstReaderIndex(current);
    const last = current.frames?.at(-1)?.index ?? current.index;
    const known =
      current.frames?.find((frame) => frame.index === index)?.href ??
      (index === first - 1 ? current.previous : index === last + 1 ? current.next : undefined) ??
      (index === 1 ? current.first : undefined);
    if (known) {
      return known;
    }

    const href = readerGalleryUrl(current);
    if (!href) {
      throw new Error(t("reader.progress.missing", { page: index }));
    }
    return galleryReaderUrl(new URL(href), index, signal);
  }

  async function galleryReaderUrl(
    gallery: URL,
    index: number,
    signal: AbortSignal,
    firstPage?: GalleryPage,
  ): Promise<string> {
    const direct = adapter.readerPageUrl?.(gallery, index);
    if (direct) {
      return direct;
    }
    const thumbnails = await galleryThumbnails(gallery, index, signal, firstPage);
    const target = thumbnails.find((thumbnail) => thumbnail.index === index);
    if (!target) {
      throw new Error(t("reader.progress.missing", { page: index }));
    }
    return target.href;
  }

  async function galleryThumbnails(
    gallery: URL,
    index: number,
    signal: AbortSignal,
    firstPage?: GalleryPage,
    priority: 0 | 3 = 0,
  ) {
    const batchUrl = adapter.galleryThumbnailPageUrl;
    const page = firstPage ?? (await loader.load(batchUrl?.(gallery, 0) ?? gallery.href, signal, false, priority)).page;
    if (page.kind !== "gallery") {
      return [];
    }
    const thumbnails = page.thumbnails;
    if (thumbnails.some((thumbnail) => thumbnail.index === index)) {
      return thumbnails;
    }

    // 首批缩略图的数量反映了用户当前在原站设定的每页条数。
    const pageSize = thumbnails.at(-1)?.index ?? 0;
    if (!batchUrl || !pageSize || thumbnails[0]?.index !== 1 || index <= pageSize) {
      return [];
    }
    const batch = await loader.load(batchUrl(gallery, Math.floor((index - 1) / pageSize)), signal, false, priority);
    return batch.page.kind === "gallery" ? batch.page.thumbnails : [];
  }

  async function lastReaderPage(gallery: ReadingGallery, signal: AbortSignal) {
    const url = new URL(gallery.href);
    const entry = await loader.load(adapter.galleryThumbnailPageUrl?.(url, 0) ?? url.href, signal);
    if (entry.page.kind !== "gallery") {
      throw new Error(t("reader.chapters.previousError"));
    }

    let total = entry.page.pages || gallery.pages;
    if (!total) {
      const first = await firstReaderPage(entry, signal);
      if (first.page.total === 1 || (!first.page.total && !first.page.next)) {
        return first;
      }
      total = first.page.total;
    }
    if (!total) {
      throw new Error(t("reader.chapters.lastPageError"));
    }

    const href = await galleryReaderUrl(url, total, signal, entry.page);
    const last = await loader.load(href, signal);
    if (last.page.kind !== "reader" || last.page.index !== total) {
      throw new Error(t("reader.chapters.lastPageError"));
    }
    return { url: last.url, page: last.page };
  }

  return { firstReaderPage, readerTargetUrl, lastReaderPage, galleryThumbnails };
}
