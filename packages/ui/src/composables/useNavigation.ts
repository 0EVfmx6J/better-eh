import { useEventListener } from "@vueuse/core";
import { nextTick, onMounted, onScopeDispose, watch, type Ref } from "vue";
import { createPageLoader, nativePageFlag } from "@better-eh/core";
import type {
  GalleryFavorite,
  GalleryPage,
  ReaderFrame,
  ReaderPage,
  ReadingGallery,
  SiteAdapter,
  SitePage,
  TagChange,
} from "@better-eh/core";
import { usePageCacheStore } from "../stores/page-cache";
import type { ReaderSnapshot } from "../stores/paged-history";
import { queuedReaderPage, readerFrame } from "../utils/reader-frames";
import { createReaderPageResolver } from "../utils/reader-pages";
import { createNavigationPager } from "./navigation-paging";
import { createNavigationState, createPaginationState, type NavigationMode, type Page } from "./navigation-state";
import { navigationState, useNavigationHistory, type QueuePosition } from "./useNavigationHistory";

/**
 * 负责站内换页，并在浏览器前进或后退时恢复阅读器和画廊的位置。
 *
 * @param adapter 当前站点使用的适配器。
 * @param initialPage 挂载时已解析好的首屏数据。
 * @param initialUrl 首屏数据对应的地址。
 * @param viewport 当前滚动容器或用于换算触点的可视视口。
 * @param pageContent 当前路由内容的根元素，用于播放换页过渡。
 * @param viewActive 可选的增强界面活动状态，离开界面时可暂停工作。
 * @return 当前路由、加载状态和浏览阅读所需的操作。
 */
export function useNavigation(
  adapter: SiteAdapter,
  initialPage: SitePage,
  initialUrl: string,
  viewport: Readonly<Ref<HTMLElement | null>>,
  pageContent: Readonly<Ref<HTMLElement | null>>,
  viewActive?: Readonly<Ref<boolean>>,
) {
  const state = createNavigationState(adapter, initialPage, initialUrl);
  const { route, reader, localPage } = state;
  const pagination = createPaginationState(state, viewActive);
  const pageCache = usePageCacheStore();
  const loader = createPageLoader(
    adapter,
    route.page.value.kind === "library" ? adapter.home(new URL(initialUrl)) : initialUrl,
    initialPage,
    pageCache,
  );
  const resolver = createReaderPageResolver(adapter, loader, readerGalleryUrl);
  const { firstReaderPage, readerTargetUrl, galleryThumbnails } = resolver;
  const pager = createNavigationPager(state, pagination, loader, resolver, viewActive);
  const pageHistory = useNavigationHistory();
  let active: AbortController | undefined;
  let pageEntrance: Animation | undefined;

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
      history.replaceState({ ...navigationState(), readingQueue: { chapters, chapter } }, "", url);
      route.currentUrl.value = url;
      reader.readerChapter.value = chapter;
      document.title = section.page.title + " · Better EH";
    }
    reader.readerIndex.value = index;
  }

  function readerGalleryUrl(current: ReaderPage): string | undefined {
    const state = navigationState();
    return current.gallery ?? (state?.previousKind === "gallery" ? state.previousUrl : undefined);
  }

  function showPageEntrance(): void {
    pageEntrance?.cancel();
    if (viewActive?.value === false || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    pageEntrance = pageContent.value?.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 230,
      easing: "ease-in-out",
    });
  }

  async function scrollToReaderFrame(chapter: number, index: number, signal: AbortSignal): Promise<boolean> {
    if (!(await reader.readerPages.value?.scrollToPage(chapter, index, signal))) {
      return false;
    }
    if (!signal.aborted) {
      route.restoringReader.value = false;
      showReaderFrame(chapter, index);
      showPageEntrance();
    }
    return true;
  }

  function cancelReaderSeek(): void {
    if (!route.seekingReader.value) {
      return;
    }
    active?.abort();
    active = undefined;
    route.seekingReader.value = false;
    route.pending.value = undefined;
  }

  function describeNavigation(mode: NavigationMode, queue: QueuePosition | undefined) {
    const reload = mode === "refresh";
    const readerStart = mode === "reader-start";
    const galleryStart = mode === "gallery-start";
    const readerSeek = mode === "reader-seek";
    const queueChapter = mode === "queue-chapter";
    const queueStart = mode === "queue-start";
    const fromStart = readerStart || galleryStart || queueStart || queueChapter;
    const push = mode === "push" || galleryStart || queueStart;
    const current = reader.activeReader.value;
    const chapters = reader.readingQueue.value;
    const preserveQueue = (readerSeek || reload || readerStart) && chapters;
    const nextQueue =
      queue ??
      (mode === "pop"
        ? navigationState()?.readingQueue
        : preserveQueue
          ? { chapters, chapter: reader.readerChapter.value }
          : undefined);
    return { reload, readerStart, readerSeek, queueChapter, fromStart, push, current, nextQueue };
  }

  function beginNavigation(
    url: string,
    mode: NavigationMode,
    plan: ReturnType<typeof describeNavigation>,
    index?: number,
  ) {
    const { reload, readerStart, readerSeek, fromStart, current } = plan;
    if (readerSeek && (!current || !index || !Number.isSafeInteger(index) || index < 1)) {
      return;
    }
    if ((reload || readerStart) && (route.pending.value || route.savingTags.value)) {
      return;
    }
    // 用户开始新的导航后，旧页面的导航和连续加载结果都不能再写回当前界面。
    active?.abort();
    pager.cancelLoadMore();
    pagination.loadMoreFailure.value = undefined;
    pagination.loadPreviousFailure.value = undefined;
    route.refreshing.value = reload;
    route.returningToStart.value = readerStart;
    route.seekingReader.value = readerSeek;
    // 相同 URL 也可能对应不同的历史条目，阅读位置只有在条目也相同时才可复用。
    const keepReader = mode === "pop" && route.page.value.kind === "reader" && pageHistory.isCurrentEntry();
    if (
      url === route.currentUrl.value &&
      !reload &&
      !fromStart &&
      !readerSeek &&
      (mode !== "pop" || keepReader) &&
      !route.restoringReader.value
    ) {
      active = undefined;
      route.pending.value = undefined;
      route.failure.value = undefined;
      return;
    }
    const request = new AbortController();
    active = request;
    route.pending.value = url;
    route.failure.value = undefined;
    return request;
  }

  async function resolveTarget(
    url: string,
    plan: ReturnType<typeof describeNavigation>,
    signal: AbortSignal,
    index?: number,
    queue?: QueuePosition,
  ) {
    // 已经加载到虚拟列表里的页直接滚过去，只有找不到时才需要请求原站。
    if (plan.queueChapter && queue && (await scrollToReaderFrame(queue.chapter, 1, signal))) {
      return;
    }
    if (!plan.readerSeek || !plan.current || !index) {
      return url;
    }
    if (await scrollToReaderFrame(reader.readerChapter.value, index, signal)) {
      return;
    }
    return readerTargetUrl(plan.current, index, signal);
  }

  async function loadEntry(
    target: string,
    mode: NavigationMode,
    plan: ReturnType<typeof describeNavigation>,
    signal: AbortSignal,
    index?: number,
  ) {
    const { reload, readerSeek, fromStart, push } = plan;
    const local = localPage(target);
    // 前进或后退时优先使用条目自己的快照，保留之前连续加载的列表和阅读内容。
    const historyId = mode === "pop" ? navigationState()?.entryId : undefined;
    const restored = pageHistory.restorePage(historyId, target);
    const readerSnapshot = pageHistory.restoreReader(historyId, target);
    const savedTail = readerSnapshot?.tail;
    let entry: {
      /**
       * 用于读取或恢复该记录的页面地址。
       */
      url: string;
      /**
       * 解析后的页面数据。
       */
      page: Page;
    } = local
      ? { url: target, page: local }
      : (restored ?? (savedTail ? { url: target, page: savedTail.page } : await loader.load(target, signal, reload)));
    if (signal.aborted) {
      return;
    }
    if (readerSeek && (entry.page.kind !== "reader" || entry.page.index !== index)) {
      throw new Error(`找不到第 ${index} 页。`);
    }
    if (fromStart) {
      entry = await firstReaderPage(entry, signal);
    }
    if (signal.aborted) {
      return;
    }
    if (push && entry.url === route.currentUrl.value) {
      return;
    }

    return { entry, restored, readerSnapshot, savedTail };
  }

  async function restoreReaderPosition(snapshot: ReaderSnapshot, title: string, signal: AbortSignal) {
    const positioned = await reader.readerPages.value?.restoreHistoryAnchor(snapshot.anchor, signal);
    if (signal.aborted) {
      return;
    }
    if (!positioned) {
      throw new Error("无法恢复阅读位置。");
    }
    document.title = (reader.activeReader.value?.title ?? title) + " · Better EH";
    route.restoringReader.value = false;
  }

  // 切换地址前保存旧位置，等新页面挂载后再恢复滚动位置。
  async function commitEntry(
    loaded: NonNullable<Awaited<ReturnType<typeof loadEntry>>>,
    mode: NavigationMode,
    plan: ReturnType<typeof describeNavigation>,
    signal: AbortSignal,
    source?: EventTarget | null,
  ) {
    const { entry, restored, readerSnapshot, savedTail } = loaded;
    const { nextQueue, reload, push } = plan;
    const readerQueue = entry.page.kind === "reader" ? nextQueue : undefined;
    if (!reload && !route.restoringReader.value) {
      rememberPage(source);
    }
    pageHistory.commit(entry.url, route.currentUrl.value, route.page.value.kind, readerQueue, push);
    route.restoringReader.value = Boolean(readerSnapshot);
    route.galleryRestoration.value = undefined;
    route.currentUrl.value = entry.url;
    reader.readerRevision.value += 1;
    reader.readingQueue.value = readerQueue?.chapters;
    // 用户看到的章节可以在列表中间，而后续预加载始终从末尾的章节接上。
    reader.readerChapter.value = readerSnapshot?.anchor.chapter ?? readerQueue?.chapter ?? 0;
    reader.tailChapter.value = savedTail?.chapter ?? reader.readerChapter.value;
    reader.tailUrl.value = savedTail?.url ?? entry.url;
    reader.earlierSections.value = readerSnapshot?.earlier ?? [];
    reader.readerIndex.value = readerSnapshot?.anchor.index ?? (entry.page.kind === "reader" ? entry.page.index : 0);
    route.page.value =
      entry.page.kind === "reader" && readerQueue && !readerSnapshot
        ? queuedReaderPage(entry.page, readerQueue.chapters[readerQueue.chapter])
        : entry.page;
    document.title = entry.page.title + " · Better EH";
    await nextTick();
    if (signal.aborted) {
      return;
    }
    if (readerSnapshot) {
      await restoreReaderPosition(readerSnapshot, entry.page.title, signal);
      if (signal.aborted) {
        return;
      }
    } else {
      const position = restored ?? (mode === "pop" ? pageHistory.restoreScrollPosition(entry.url) : undefined);
      viewport.value?.scrollTo({ top: position?.scrollTop ?? 0, behavior: "instant" });
      route.galleryRestoration.value = position?.anchor;
    }
    if (!reload) {
      showPageEntrance();
    }
  }

  async function navigate(
    url: string | undefined,
    mode: NavigationMode = "push",
    index?: number,
    queue?: QueuePosition,
    source?: EventTarget | null,
  ): Promise<void> {
    if (!url) {
      return;
    }
    const plan = describeNavigation(mode, queue);
    const request = beginNavigation(url, mode, plan, index);
    if (!request) {
      return;
    }
    try {
      const target = await resolveTarget(url, plan, request.signal, index, queue);
      if (!target) {
        return;
      }
      const loaded = await loadEntry(target, mode, plan, request.signal, index);
      if (!loaded || request.signal.aborted) {
        return;
      }
      await commitEntry(loaded, mode, plan, request.signal, source);
    } catch (error) {
      if (!request.signal.aborted) {
        route.failure.value = {
          url,
          mode,
          index,
          queue,
          message: error instanceof Error ? error.message : "页面加载失败。",
        };
      }
    } finally {
      // 旧请求完成时可能已有新请求接管，只有当前请求可以清掉加载状态。
      if (active === request) {
        active = undefined;
        route.pending.value = undefined;
        route.refreshing.value = false;
        route.returningToStart.value = false;
        route.seekingReader.value = false;
      }
    }
  }

  function rememberPage(source?: EventTarget | null): void {
    const tail = reader.readerSections.value.at(-1);
    const anchor =
      tail && reader.readerPages.value?.captureHistoryAnchor(reader.readerChapter.value, reader.readerIndex.value);
    const snapshot = tail && anchor ? { anchor, tail, earlier: reader.earlierSections.value } : undefined;
    pageHistory.remember(route.currentUrl.value, route.page.value, viewport.value, source, snapshot);
  }

  function returnToReaderStart(chapter = reader.readerChapter.value, index = reader.readerIndex.value): Promise<void> {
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

  function retryNavigation(): void {
    const request = route.failure.value;
    if (request) {
      void navigate(request.url, request.mode, request.index, request.queue);
    }
  }

  async function loadReaderImage(frame: ReaderFrame, signal: AbortSignal): Promise<ReaderFrame> {
    const entry = await loader.load(frame.reloadHref ?? frame.href, signal, true);
    if (
      entry.page.kind !== "reader" ||
      entry.page.index !== frame.index ||
      adapter.pageCacheGroup(new URL(entry.url)).key !== adapter.pageCacheGroup(new URL(frame.href)).key
    ) {
      throw new Error("原站没有返回这一页的图片。");
    }
    return entry.page.frames?.find((item) => item.index === frame.index) ?? readerFrame(entry.page, entry.url);
  }

  async function loadReaderThumbnails(chapter: number, index: number, signal: AbortSignal) {
    const section = reader.readerSections.value.find((section) => section.chapter === chapter);
    const href = section && readerGalleryUrl(section.page);
    return href ? galleryThumbnails(new URL(href), index, signal) : [];
  }

  async function updateGalleryFavorite(gallery: GalleryPage): Promise<GalleryFavorite> {
    const favorite = await loader.updateGalleryFavorite(gallery);
    const url = new URL(gallery.href);
    const group = adapter.pageCacheGroup(url).key;
    const matchesGallery = (href: string) => adapter.pageCacheGroup(new URL(href)).key === group;
    // 同一个画廊的缩略图分页和历史快照都应显示最新收藏状态。
    pageCache.update("gallery", (entry) =>
      entry.page.kind === "gallery" && matchesGallery(entry.url)
        ? { ...entry, page: { ...entry.page, favorite } }
        : entry,
    );
    pageHistory.updateGalleryFavorite(matchesGallery, favorite);
    if (route.page.value.kind === "gallery" && matchesGallery(route.page.value.href)) {
      route.page.value = { ...route.page.value, favorite };
    }

    const href = adapter.navigation?.(url).find((item) => item.id === "favorites")?.href;
    if (href) {
      const favorites = new URL(href);
      const matchesFavorites = (href: string) => {
        const candidate = new URL(href);
        return (
          candidate.origin === favorites.origin &&
          candidate.pathname.replace(/\/$/, "") === favorites.pathname.replace(/\/$/, "")
        );
      };
      pageCache.update("catalog", (entry) => (matchesFavorites(entry.url) ? undefined : entry));
      pageHistory.clearCatalogs(matchesFavorites);
    }
    return favorite;
  }

  async function commitTagChange(change: TagChange): Promise<void> {
    const current = route.page.value;
    if (current.kind !== "tags") {
      return;
    }
    if (route.refreshing.value || route.savingTags.value) {
      throw new Error("请等当前操作完成后再试。");
    }
    route.savingTags.value = true;
    try {
      const updated = await loader.submitTagChange(route.currentUrl.value, current, change);
      pageHistory.clearCatalogs();
      if (route.page.value.kind === "tags" && route.page.value.activeGroup === updated.activeGroup) {
        route.page.value = updated;
      }
    } finally {
      route.savingTags.value = false;
    }
  }

  function connectLifecycle() {
    const stopNavigation = () => {
      active?.abort();
      pager.cancelLoadMore();
      pageEntrance?.cancel();
    };
    onMounted(showPageEntrance);
    onScopeDispose(stopNavigation);
    if (viewActive) {
      watch(viewActive, (visible) => {
        if (!visible) {
          stopNavigation();
        }
      });
    }
    history.scrollRestoration = "manual";
    useEventListener(window, "popstate", () => {
      if (history.state?.[nativePageFlag] !== true) {
        void navigate(location.href, "pop");
      }
    });
  }

  function readerControls() {
    return {
      readerIndex: reader.readerIndex,
      readerChapter: reader.readerChapter,
      readerSections: reader.readerSections,
      activeReader: reader.activeReader,
      readingQueue: reader.readingQueue,
      readerRevision: reader.readerRevision,
      startReadingQueue,
      openReaderChapter,
      showReaderFrame,
      cancelReaderSeek,
      returnToReaderStart,
      loadReaderImage,
      loadReaderThumbnails,
      readerGalleryUrl,
    };
  }

  connectLifecycle();
  return {
    ...route,
    ...pagination,
    ...pager,
    ...readerControls(),
    navigationState,
    navigate,
    retryNavigation,
    updateGalleryFavorite,
    loadGalleryComments: loader.loadComments,
    refreshGalleryComments: loader.refreshGalleryComments,
    loadGalleryCommentTotal: adapter.galleryCommentsUrl ? loader.loadGalleryCommentTotal : undefined,
    commitTagChange,
  };
}
