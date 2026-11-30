import type { ReadingGallery, SitePage } from "@better-eh/core";
import { usePagedHistoryStore, type ReaderSnapshot } from "../stores/paged-history";
import { captureScrollPosition, type GalleryScrollPosition } from "../utils/gallery-scroll";
import type { LibraryPage } from "../utils/reading-library-route";

type Page = SitePage | LibraryPage;

/**
 * 记录阅读队列包含的画廊和当前章节。
 */
export interface QueuePosition {
  /**
   * 阅读队列中的画廊，顺序就是章节播放顺序。
   */
  chapters: readonly ReadingGallery[];
  /**
   * 章节在当前阅读队列中的索引，从零开始。
   */
  chapter: number;
}

interface NavigationState {
  /**
   * 脚本为浏览器历史条目分配的唯一标识。
   */
  entryId?: string;
  /**
   * 这个历史条目是否由 Better EH 的站内导航创建。
   */
  betterEh?: boolean;
  /**
   * 进入当前条目之前显示的页面地址。
   */
  previousUrl?: string;
  /**
   * 进入当前条目之前的页面类型。
   */
  previousKind?: Page["kind"];
  /**
   * 该条目携带的阅读队列和当前章节。
   */
  readingQueue?: QueuePosition;
}

/**
 * 读取 Better EH 放在当前浏览器历史条目里的导航状态。
 *
 * @return 当前历史记录的状态，未保存过时返回空值。
 */
export function navigationState(): NavigationState | null {
  return history.state;
}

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
  const scrollPositions = new Map<string, GalleryScrollPosition>();
  // 浏览器触发前进或后退时，history.state 已经指向目标。这里仍记住刚离开的条目，供保存位置使用。
  let entryId = navigationState()?.entryId ?? newHistoryId();
  if (!navigationState()?.entryId) {
    history.replaceState({ ...navigationState(), entryId }, "");
  }

  function isCurrentEntry(): boolean {
    return navigationState()?.entryId === entryId;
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
    if (page.kind === "catalog" || page.kind === "gallery") {
      pagedHistory.save(entryId, { url, page, ...position });
    } else {
      scrollPositions.set(url, position);
    }
  }

  function commit(
    url: string,
    previousUrl: string,
    previousKind: Page["kind"],
    readingQueue: QueuePosition | undefined,
    push: boolean,
  ): void {
    const previous = navigationState();
    const nextId = push ? newHistoryId() : (previous?.entryId ?? newHistoryId());
    const state = { ...previous, entryId: nextId, readingQueue } satisfies NavigationState;
    if (push) {
      history.pushState({ entryId: nextId, betterEh: true, previousUrl, previousKind, readingQueue }, "", url);
    } else if (url !== location.href || state.readingQueue || previous?.readingQueue || !previous?.entryId) {
      history.replaceState(state, "", url);
    }
    entryId = nextId;
  }

  // 滚过章节边界时更新当前地址，后退仍然回到进入阅读器之前的页面。
  function replaceReadingChapter(url: string, readingQueue: QueuePosition): void {
    history.replaceState({ ...navigationState(), readingQueue }, "", url);
  }

  return {
    remember,
    commit,
    replaceReadingChapter,
    isCurrentEntry,
    restorePage: pagedHistory.restore,
    restoreReader: pagedHistory.restoreReader,
    restoreScrollPosition: (url: string) => scrollPositions.get(url),
    clearCatalogs: pagedHistory.clearCatalogs,
    updateGalleryFavorite: pagedHistory.updateGalleryFavorite,
  };
}
