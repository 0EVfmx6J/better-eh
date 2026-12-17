import type { Ref } from "vue";
import type { PageLoader, ReaderFrame, ReaderPage, ReadingGallery, SiteAdapter } from "@better-eh/core";
import { t } from "../i18n";
import type { ReaderSnapshot } from "../stores/types/paged-history";
import { readNavigationState } from "../utils/navigation-history";
import { queuedReaderPage, readerFrame } from "../utils/reader-frames";
import { createReaderPageResolver } from "../utils/reader-pages";
import type { Page, QueuePosition } from "../utils/types/navigation-history";
import type { createNavigationState } from "./createNavigationState";
import type { Navigate } from "./types/navigation";
import { type useNavigationHistory } from "./useNavigationHistory";

/**
 * 管理阅读器的章节、当前帧和阅读位置，并解析缩略图与正文图。
 *
 * @param state 阅读器和页面共用的响应式状态。
 * @param adapter 当前站点的阅读页和画廊地址规则。
 * @param loader 读取正文图和画廊页面的加载器。
 * @param pageHistory 确认和更新当前浏览器历史条目的接口。
 * @param viewActive 增强界面当前是否可交互。
 * @return 阅读器位置操作、页面解析方法和阅读命令。
 */
export function useReaderNavigation(
  state: ReturnType<typeof createNavigationState>,
  adapter: SiteAdapter,
  loader: Pick<PageLoader, "load">,
  pageHistory: Pick<ReturnType<typeof useNavigationHistory>, "isCurrentEntry" | "replaceReadingChapter">,
  viewActive?: Readonly<Ref<boolean>>,
) {
  const { route, reader } = state;
  const resolver = createReaderPageResolver(adapter, loader, readerGalleryUrl);
  const { galleryThumbnails } = resolver;

  function showReaderFrame(chapter: number, index: number): void {
    if (viewActive?.value === false || !pageHistory.isCurrentEntry()) {
      return;
    }
    const chapters = reader.readingQueue.value;
    if (chapter !== reader.readerChapter.value && chapters) {
      const section = reader.readerSections.value.find((item) => item.chapter === chapter);
      if (!section) {
        return;
      }
      const url = section.page.frames?.find((frame) => frame.index === index)?.href ?? section.url;
      pageHistory.replaceReadingChapter(url, { chapters, chapter });
      route.currentUrl.value = url;
      reader.readerChapter.value = chapter;
      document.title = section.page.title + " · Better EH";
    }
    reader.readerIndex.value = index;
  }

  function readerGalleryUrl(current: ReaderPage): string | undefined {
    const state = readNavigationState();
    return current.gallery ?? (state?.previousKind === "gallery" ? state.previousUrl : undefined);
  }

  async function scrollToReaderFrame(
    chapter: number,
    index: number,
    signal: AbortSignal,
    onPositioned: () => void,
  ): Promise<boolean> {
    if (!(await reader.readerPages.value?.scrollToPage(chapter, index, signal))) {
      return false;
    }
    if (!signal.aborted) {
      route.restoringReader.value = false;
      showReaderFrame(chapter, index);
      onPositioned();
    }
    return true;
  }

  async function restoreReaderPosition(snapshot: ReaderSnapshot, title: string, signal: AbortSignal) {
    const positioned = await reader.readerPages.value?.restoreHistoryAnchor(snapshot.anchor, signal);
    if (signal.aborted) {
      return;
    }
    if (!positioned) {
      throw new Error(t("reader.progress.restoreError"));
    }
    document.title = (reader.activeReader.value?.title ?? title) + " · Better EH";
    route.restoringReader.value = false;
  }

  function captureSnapshot(): Omit<ReaderSnapshot, "url"> | undefined {
    const tail = reader.readerSections.value.at(-1);
    const anchor =
      tail && reader.readerPages.value?.captureHistoryAnchor(reader.readerChapter.value, reader.readerIndex.value);
    return tail && anchor ? { anchor, tail, earlier: reader.earlierSections.value } : undefined;
  }

  /**
   * 换到普通页面时清掉上一段阅读状态。恢复历史时则用快照还原已加载的章节。
   */
  function syncReaderOnNavigation(
    entry: {
      /**
       * 实际打开的页面地址。
       */
      url: string;
      /**
       * 解析后的页面数据。
       */
      page: Page;
    },
    readerQueue?: QueuePosition,
    readerSnapshot?: ReaderSnapshot,
  ): Page {
    const savedTail = readerSnapshot?.tail;
    reader.readerRevision.value += 1;
    reader.readingQueue.value = readerQueue?.chapters;
    // 用户看到的章节可以在列表中间，而后续预加载始终从末尾的章节接上。
    reader.readerChapter.value = readerSnapshot?.anchor.chapter ?? readerQueue?.chapter ?? 0;
    reader.tailChapter.value = savedTail?.chapter ?? reader.readerChapter.value;
    reader.tailUrl.value = savedTail?.url ?? entry.url;
    reader.earlierSections.value = readerSnapshot?.earlier ?? [];
    reader.readerIndex.value = readerSnapshot?.anchor.index ?? (entry.page.kind === "reader" ? entry.page.index : 0);
    return entry.page.kind === "reader" && readerQueue && !readerSnapshot
      ? queuedReaderPage(entry.page, readerQueue.chapters[readerQueue.chapter])
      : entry.page;
  }

  async function loadReaderImage(frame: ReaderFrame, signal: AbortSignal): Promise<ReaderFrame> {
    const entry = await loader.load(frame.reloadHref ?? frame.href, signal, true, 0);
    if (
      entry.page.kind !== "reader" ||
      entry.page.index !== frame.index ||
      adapter.pageCacheGroup(new URL(entry.url)).key !== adapter.pageCacheGroup(new URL(frame.href)).key
    ) {
      throw new Error(t("reader.image.missing"));
    }
    return entry.page.frames?.find((item) => item.index === frame.index) ?? readerFrame(entry.page, entry.url);
  }

  async function loadReaderThumbnails(chapter: number, index: number, signal: AbortSignal) {
    const section = reader.readerSections.value.find((section) => section.chapter === chapter);
    const href = section && readerGalleryUrl(section.page);
    return href ? galleryThumbnails(new URL(href), index, signal, undefined, 3) : [];
  }

  /**
   * 将阅读命令绑定到统一导航入口，继续复用其取消、重试和历史恢复机制。
   */
  function controls(navigate: Navigate) {
    function returnToReaderStart(
      chapter = reader.readerChapter.value,
      index = reader.readerIndex.value,
    ): Promise<void> {
      const current = reader.activeReader.value;
      if (!current) {
        return Promise.resolve();
      }
      if (reader.readingQueue.value) {
        if (index === 1) {
          return openReaderChapter(chapter - 1);
        }
        if (chapter !== reader.readerChapter.value) {
          return openReaderChapter(chapter);
        }
        return navigate(route.currentUrl.value, "reader-seek", 1);
      }
      const first = current.first ?? (current.index === 2 ? current.previous : undefined);
      return navigate(first ?? readerGalleryUrl(current) ?? route.currentUrl.value, "reader-start");
    }

    function startReadingQueue(chapters: readonly ReadingGallery[]): Promise<void> {
      return navigate(chapters[0]?.href, "queue-start", undefined, { chapters, chapter: 0 });
    }

    function openReaderChapter(chapter: number): Promise<void> {
      const chapters = reader.readingQueue.value;
      const gallery = chapters?.[chapter];
      if (!chapters || !gallery) {
        return Promise.resolve();
      }
      return navigate(gallery.href, "queue-chapter", undefined, { chapters, chapter });
    }

    return {
      readerIndex: reader.readerIndex,
      readerChapter: reader.readerChapter,
      readerSections: reader.readerSections,
      activeReader: reader.activeReader,
      readingQueue: reader.readingQueue,
      readerRevision: reader.readerRevision,
      readerPages: reader.readerPages,
      returnToReaderStart,
      startReadingQueue,
      openReaderChapter,
      showReaderFrame,
      readerGalleryUrl,
      loadReaderImage,
      loadReaderThumbnails,
    };
  }

  return {
    resolver,
    captureSnapshot,
    syncReaderOnNavigation,
    restoreReaderPosition,
    scrollToReaderFrame,
    controls,
  };
}
