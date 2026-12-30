import type { Ref } from "vue";
import type { PageLoader, ReaderPage } from "@better-eh/core";
import { t } from "../i18n";
import { appendUnique } from "../utils/append-unique";
import { firstReaderIndex, queuedReaderPage, readerHasNext, readerPageFrames } from "../utils/reader-frames";
import type { createReaderPageResolver } from "../utils/reader-pages";
import type { createNavigationState } from "./createNavigationState";
import type { createPaginationState } from "./createPaginationState";

type Direction = "next" | "previous";

/**
 * 加载相邻页面或章节，不新增浏览器历史条目。
 *
 * @param options 导航和阅读器使用的共享状态。
 * @param pagination 用于连续加载的响应式状态。
 * @param loader 可获取原站页面的加载器。
 * @param options3 定位章节起始、末尾及指定页的解析方法。
 * @param viewActive 可选的增强界面活动状态。
 * @return 连续加载、取消与重试所用的方法。
 */
export function createNavigationPager(
  { route, reader }: ReturnType<typeof createNavigationState>,
  pagination: ReturnType<typeof createPaginationState>,
  loader: PageLoader,
  { firstReaderPage, lastReaderPage, readerTargetUrl }: ReturnType<typeof createReaderPageResolver>,
  viewActive?: Readonly<Ref<boolean>>,
) {
  let appendController: AbortController | undefined;
  function cancelLoadMore() {
    appendController?.abort();
  }
  function nextLoad(direction: Direction) {
    if (viewActive?.value === false || route.pending.value || appendController || !route.currentUrl.value) {
      return;
    }
    const prepend = direction === "previous";
    const routePage = route.page.value;
    // 向前补内容看的是已加载列表的开头，不能从当前读到的章节推算。
    const leading = prepend ? reader.firstSection.value : undefined;
    const current = leading?.page ?? routePage;
    if (
      current.kind === "tags" ||
      current.kind === "library" ||
      current.kind === "preferences" ||
      current.kind === "sync-settings" ||
      current.kind === "books" ||
      current.kind === "rate-limited" ||
      (prepend && current.kind !== "reader")
    ) {
      return;
    }
    const chapter = prepend
      ? reader.previousChapter.value
      : current.kind === "reader" && !readerHasNext(current)
        ? reader.nextChapter.value
        : undefined;
    if (
      current.kind === "reader" &&
      (prepend
        ? !pagination.hasPrevious.value
        : !pagination.canLoadNextPage.value && !pagination.canLoadNextChapter.value)
    ) {
      return;
    }
    const routeUrl = leading?.url ?? reader.tailUrl.value;
    const loading = prepend ? pagination.loadingPrevious : pagination.loadingMore;
    const errorMessage = prepend ? pagination.loadPreviousFailure : pagination.loadMoreFailure;

    return { prepend, routePage, leading, current, chapter, routeUrl, loading, errorMessage };
  }

  type Load = NonNullable<ReturnType<typeof nextLoad>>;
  type Entry = Awaited<ReturnType<typeof loader.load>>;

  /**
   * 先加载新章节的开头，再切换阅读器当前显示的章节。
   */
  async function appendChapter(load: Load, entry: Entry, signal: AbortSignal): Promise<boolean> {
    const { leading, chapter, routePage } = load;
    if (!chapter) {
      return false;
    }
    if (leading && entry.page.kind === "reader") {
      reader.earlierSections.value = [
        { chapter: leading.chapter - 1, url: entry.url, page: queuedReaderPage(entry.page, chapter) },
        ...reader.earlierSections.value,
      ];
      return true;
    }
    const next = await firstReaderPage(entry, signal);
    if (signal.aborted || route.page.value !== routePage) {
      return false;
    }
    reader.earlierSections.value = reader.readerSections.value;
    reader.tailChapter.value += 1;
    reader.tailUrl.value = next.url;
    route.page.value = queuedReaderPage(next.page, chapter);
    return true;
  }

  function appendPage(load: Load, entry: Entry, direction: Direction, targetUrl: string) {
    const { current, leading, routeUrl } = load;
    if (current.kind === "catalog" && entry.page.kind === "catalog") {
      route.page.value = {
        ...current,
        items: appendUnique(current.items, entry.page.items, (item) => item.href),
        tailJump: entry.page.jump ?? null,
        next: entry.page.next === targetUrl ? undefined : entry.page.next,
      };
      return;
    }
    if (current.kind === "gallery" && entry.page.kind === "gallery") {
      route.page.value = {
        ...current,
        thumbnails: appendUnique(current.thumbnails, entry.page.thumbnails, (item) => item.href),
        next: entry.page.next === targetUrl ? undefined : entry.page.next,
      };
      return;
    }
    if (current.kind !== "reader" || entry.page.kind !== "reader") {
      return;
    }
    const nextPage = mergeFrames(
      current,
      entry.page,
      routeUrl,
      entry.url,
      targetUrl,
      direction,
      Boolean(reader.readingQueue.value),
    );
    if (leading && reader.earlierSections.value.length) {
      reader.earlierSections.value = [{ ...leading, page: nextPage }, ...reader.earlierSections.value.slice(1)];
      return;
    }
    route.page.value = nextPage;
  }

  async function loadMore(direction: Direction = "next"): Promise<void> {
    const load = nextLoad(direction);
    if (!load) {
      return;
    }
    const { prepend, routePage, leading, current, chapter, loading, errorMessage } = load;
    const request = new AbortController();
    appendController = request;
    loading.value = true;

    try {
      const targetUrl =
        chapter?.href ??
        current[direction] ??
        (prepend && current.kind === "reader"
          ? await readerTargetUrl(current, firstReaderIndex(current) - 1, request.signal)
          : undefined);
      if (!targetUrl) {
        return;
      }
      const entry =
        prepend && chapter
          ? await lastReaderPage(chapter, request.signal)
          : await loader.load(targetUrl, request.signal, false, current.kind === "reader" ? 2 : 3);
      // 主页面可能在加载期间被导航或刷新替换，旧响应不能合并到新页面。
      if (request.signal.aborted || route.page.value !== routePage) {
        return;
      }
      if (leading && entry.page.kind !== "reader") {
        throw new Error(t("common.scroll.previousError"));
      }

      if (chapter) {
        if (!(await appendChapter(load, entry, request.signal))) {
          return;
        }
      } else {
        appendPage(load, entry, direction, targetUrl);
      }
      errorMessage.value = undefined;
    } catch (error) {
      if (!request.signal.aborted) {
        errorMessage.value = error instanceof Error ? error.message : t("common.scroll.moreError");
      }
    } finally {
      if (appendController === request) {
        appendController = undefined;
        loading.value = false;
      }
    }
  }

  async function retryLoadMore(direction: "next" | "previous" = "next"): Promise<void> {
    if (route.pending.value || appendController) {
      return;
    }
    if (direction === "next") {
      pagination.loadMoreFailure.value = undefined;
    }
    await loadMore(direction);
  }

  return { loadMore, cancelLoadMore, retryLoadMore };
}

function mergeFrames(
  current: ReaderPage,
  nextPage: ReaderPage,
  routeUrl: string,
  nextUrl: string,
  targetUrl: string,
  direction: Direction,
  hasQueue: boolean,
): ReaderPage {
  const prepend = direction === "previous";
  const oldFrames = readerPageFrames(current, routeUrl);
  const incoming = readerPageFrames(nextPage, nextUrl);
  const firstIndex = firstReaderIndex(current);
  const lastIndex = oldFrames.at(-1)?.index ?? current.index;
  // 一次响应可能带多帧，只从已加载范围外补入图片。队列向前加载时还要确认紧邻页存在。
  const adjacentFrames = incoming.filter((frame) => (prepend ? frame.index < firstIndex : frame.index > lastIndex));
  if (prepend && hasQueue && !adjacentFrames.some((frame) => frame.index === firstIndex - 1)) {
    throw new Error(t("reader.progress.missing", { page: firstIndex - 1 }));
  }
  const frames = prepend
    ? appendUnique(adjacentFrames, oldFrames, (item) => item.href)
    : appendUnique(oldFrames, adjacentFrames, (item) => item.href);
  const nextLink = nextPage[direction];
  // 原站若指回同一地址或没有给出新帧，就停止沿这个链接自动加载。
  const boundary = nextLink === targetUrl || frames.length === oldFrames.length ? undefined : nextLink;
  return { ...current, [direction]: boundary, frames };
}
