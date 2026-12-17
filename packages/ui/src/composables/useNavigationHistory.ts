import { usePagedHistoryStore } from "../stores/paged-history";
import type { ReaderSnapshot } from "../stores/types/paged-history";
import { captureScrollPosition } from "../utils/gallery-scroll";
import { readNavigationState } from "../utils/navigation-history";
import type { GalleryScrollPosition } from "../utils/types/gallery-scroll";
import type { NavigationState, Page, QueuePosition } from "../utils/types/navigation-history";

function newHistoryId(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(2))).join("-");
}

/**
 * 保存每个历史条目的滚动和阅读位置，在前进或后退时取回。
 *
 * @return 保存、提交和恢复浏览器历史位置所需的方法。
 */
export function useNavigationHistory() {
  const pagedHistory = usePagedHistoryStore();
  const scrollPositions = new Map<
    string,
    GalleryScrollPosition & {
      /**
       * 用于读取或恢复此位置的页面地址。
       */
      url: string;
    }
  >();
  // 浏览器触发前进或后退时，history.state 已经指向目标。这里仍记住刚离开的条目，供保存位置使用。
  let entryId = readNavigationState()?.entryId ?? newHistoryId();
  if (!readNavigationState()?.entryId) {
    history.replaceState({ ...readNavigationState(), entryId }, "");
  }

  function isCurrentEntry(): boolean {
    return readNavigationState()?.entryId === entryId;
  }

  function remember(
    url: string,
    page: Page,
    viewport: HTMLElement | null,
    source: EventTarget | null | undefined,
    reader?: Omit<ReaderSnapshot, "url">,
  ): void {
    if (page.kind === "reader") {
      if (reader) {
        pagedHistory.saveReader(entryId, { url, ...reader });
      }
      return;
    }
    const position = captureScrollPosition(viewport, source);
    if (page.kind === "catalog" || page.kind === "gallery" || page.kind === "rate-limited") {
      pagedHistory.save(entryId, { url, page, ...position });
    } else {
      scrollPositions.delete(entryId);
      scrollPositions.set(entryId, { url, ...position });
      const oldest = scrollPositions.keys().next();
      if (scrollPositions.size > 24 && !oldest.done) {
        scrollPositions.delete(oldest.value);
      }
    }
  }

  function commit(
    url: string,
    previousUrl: string,
    previousKind: Page["kind"],
    readingQueue: QueuePosition | undefined,
    push: boolean,
  ): void {
    const previous = readNavigationState();
    const nextId = push ? newHistoryId() : (previous?.entryId ?? newHistoryId());
    const state = { ...previous, entryId: nextId, readingQueue } satisfies NavigationState;
    if (push) {
      history.pushState({ entryId: nextId, betterEh: true, previousUrl, previousKind, readingQueue }, "", url);
    } else if (url !== location.href || state.readingQueue || previous?.readingQueue || !previous?.entryId) {
      history.replaceState(state, "", url);
    }
    entryId = nextId;
  }

  /**
   * 滚过章节边界时更新当前地址，后退仍然回到进入阅读器之前的页面。
   */
  function replaceReadingChapter(url: string, readingQueue: QueuePosition): void {
    history.replaceState({ ...readNavigationState(), readingQueue }, "", url);
  }

  return {
    remember,
    commit,
    replaceReadingChapter,
    isCurrentEntry,
    restorePage: pagedHistory.restore,
    restoreReader: pagedHistory.restoreReader,
    restoreScrollPosition: (url: string) => {
      const position = scrollPositions.get(entryId);
      return position?.url === url ? position : undefined;
    },
    clearCatalogs: pagedHistory.clearCatalogs,
    updateGalleryFavorite: pagedHistory.updateGalleryFavorite,
  };
}
