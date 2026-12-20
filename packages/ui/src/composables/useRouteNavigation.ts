import { useEventListener } from "@vueuse/core";
import { nextTick, onMounted, onScopeDispose, watch, type Ref } from "vue";
import { useRouter } from "vue-router";
import { nativePageFlag, SiteAccessError, type PageLoader } from "@better-eh/core";
import { t, siteText, locale } from "../i18n";
import { pagePath } from "../routing/pagePath";
import { readNavigationState } from "../utils/navigation-history";
import { stopScrollMomentum } from "../utils/stop-scroll-momentum";
import type { Page, QueuePosition } from "../utils/types/navigation-history";
import type { createNavigationState } from "./createNavigationState";
import type { createPaginationState } from "./createPaginationState";
import type { NavigationMode } from "./types/navigation";
import { type useNavigationHistory } from "./useNavigationHistory";
import type { useReaderNavigation } from "./useReaderNavigation";

interface NavigationView {
  /**
   * 容纳画廊、详情页或阅读器的滚动容器。
   */
  viewport: Readonly<Ref<HTMLElement | null>>;
  /**
   * 用于播放换页动画的正文容器。
   */
  pageContent: Readonly<Ref<HTMLElement | null>>;
  /**
   * 增强界面是否仍然在前台。
   */
  viewActive?: Readonly<Ref<boolean>>;
}

/**
 * 处理站内导航请求、取消、重试和浏览器前进后退。
 *
 * @param state 当前页面与阅读器共用的导航状态。
 * @param pagination 连续加载状态，切换页面时会清掉旧错误。
 * @param cancelLoadMore 取消当前分页请求的方法。
 * @param loader 用于读取站点页面的数据加载器。
 * @param pageHistory 管理浏览器历史条目和页面快照的接口。
 * @param readerNavigation 负责定位阅读帧和恢复阅读位置的操作。
 * @param view 滚动容器、正文容器及增强界面的活动状态。
 * @return 导航、重试和取消阅读跳转的方法。
 */
export function useRouteNavigation(
  state: ReturnType<typeof createNavigationState>,
  pagination: Pick<ReturnType<typeof createPaginationState>, "loadMoreFailure" | "loadPreviousFailure">,
  cancelLoadMore: () => void,
  loader: Pick<PageLoader, "load">,
  pageHistory: ReturnType<typeof useNavigationHistory>,
  readerNavigation: Pick<
    ReturnType<typeof useReaderNavigation>,
    "syncReaderOnNavigation" | "captureSnapshot" | "restoreReaderPosition" | "scrollToReaderFrame" | "resolver"
  >,
  view: NavigationView,
) {
  const { route, reader, localPage } = state;
  const router = useRouter();
  const { viewport, pageContent, viewActive } = view;
  const { syncReaderOnNavigation, captureSnapshot, restoreReaderPosition, scrollToReaderFrame, resolver } =
    readerNavigation;
  const { firstReaderPage, readerTargetUrl } = resolver;
  let active: AbortController | undefined;
  let pageEntrance: Animation | undefined;

  function showPageEntrance(readerMove = false): void {
    pageEntrance?.cancel();
    if (
      (readerMove && pageContent.value?.querySelector(".paged-reader")) ||
      viewActive?.value === false ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    pageEntrance = pageContent.value?.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 230,
      easing: "ease-in-out",
    });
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
        ? readNavigationState()?.readingQueue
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
    cancelLoadMore();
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
    const positioned = () => showPageEntrance(true);
    // 已经加载到虚拟列表里的页直接滚过去，只有找不到时才需要请求原站。
    if (plan.queueChapter && queue && (await scrollToReaderFrame(queue.chapter, 1, signal, positioned))) {
      return;
    }
    if (!plan.readerSeek || !plan.current || !index) {
      return url;
    }
    if (await scrollToReaderFrame(reader.readerChapter.value, index, signal, positioned)) {
      return;
    }
    return readerTargetUrl(plan.current, index, signal);
  }

  async function locateThumbnail(page: Page, index: number, signal: AbortSignal) {
    if (page.kind !== "gallery") {
      return;
    }
    let target = page.thumbnails.find((item) => item.index === index);
    if (!target) {
      const items = await resolver.galleryThumbnails(new URL(page.href), index, signal);
      target = items.find((item) => item.index === index);
      if (target?.galleryPageHref) {
        const entry = await loader.load(target.galleryPageHref, signal);
        if (entry.page.kind === "gallery") {
          return { entry, href: target.href };
        }
      }
    }
    if (target) {
      return { href: target.href };
    }
  }

  async function loadEntry(
    target: string,
    mode: NavigationMode,
    plan: ReturnType<typeof describeNavigation>,
    signal: AbortSignal,
    index?: number,
  ) {
    const { reload, readerSeek, fromStart, push } = plan;
    const landing = route.galleryTarget.value;
    route.galleryTarget.value = undefined;
    const local = localPage(target);
    // 前进或后退时优先使用条目自己的快照，保留之前连续加载的列表和阅读内容。
    const historyId = mode === "pop" ? readNavigationState()?.entryId : undefined;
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
      : (restored ??
        (savedTail
          ? { url: target, page: savedTail.page }
          : await loader.load(target, signal, reload, readerSeek ? 0 : 1)));
    if (signal.aborted) {
      return;
    }
    if (readerSeek && (entry.page.kind !== "reader" || entry.page.index !== index)) {
      throw new Error(t("reader.progress.missing", { page: index }));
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

    const thumbnail =
      landing?.href === target
        ? await locateThumbnail(entry.page, landing.index, signal).catch(() => undefined)
        : undefined;
    return { entry: thumbnail?.entry ?? entry, restored, readerSnapshot, highlight: thumbnail?.href };
  }

  function restoreGallery(loaded: NonNullable<Awaited<ReturnType<typeof loadEntry>>>, mode: NavigationMode) {
    const position =
      loaded.restored ?? (mode === "pop" ? pageHistory.restoreScrollPosition(loaded.entry.url) : undefined);
    viewport.value?.scrollTo({ top: position?.scrollTop ?? 0, behavior: "instant" });
    route.galleryRestoration.value = loaded.highlight
      ? {
          group: "thumbnails",
          href: loaded.highlight,
          offset: Math.max(120, (viewport.value?.clientHeight ?? 0) * 0.28),
          highlight: true,
        }
      : position?.anchor;
  }

  /**
   * 切换地址前保存旧位置，等新页面挂载后再恢复滚动位置。
   */
  async function commitEntry(
    loaded: NonNullable<Awaited<ReturnType<typeof loadEntry>>>,
    mode: NavigationMode,
    plan: ReturnType<typeof describeNavigation>,
    signal: AbortSignal,
    source?: EventTarget | null,
  ) {
    const { entry, readerSnapshot } = loaded;
    const { nextQueue, reload, push } = plan;
    const readerQueue = entry.page.kind === "reader" ? nextQueue : undefined;
    const scroll = viewport.value;
    const openingGallery = push && entry.page.kind === "gallery";
    // 列表和详情共用滚动容器，先停住触屏惯性，避免详情回顶后继续滚动。
    if (openingGallery && scroll?.scrollTop && window.matchMedia("(any-pointer: coarse)").matches) {
      await stopScrollMomentum(scroll);
      if (signal.aborted || viewport.value !== scroll) {
        return;
      }
    }
    if (!reload && !route.restoringReader.value) {
      pageHistory.remember(route.currentUrl.value, route.page.value, scroll, source, captureSnapshot());
    }
    pageHistory.commit(entry.url, route.currentUrl.value, route.page.value.kind, readerQueue, push);
    route.restoringReader.value = Boolean(readerSnapshot);
    route.galleryRestoration.value = undefined;
    route.currentUrl.value = entry.url;
    route.page.value = syncReaderOnNavigation(entry, readerQueue, readerSnapshot);
    updateTitle(entry.page);
    const path = pagePath(entry.page);
    if (router.currentRoute.value.path !== path) {
      await router.replace(path);
    }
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
      restoreGallery(loaded, mode);
    }
    if (!reload) {
      showPageEntrance(plan.readerSeek || plan.queueChapter);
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
        const rateLimit = error instanceof SiteAccessError ? error.rateLimit : undefined;
        if (rateLimit && route.page.value.kind === "rate-limited") {
          route.page.value = { ...route.page.value, limit: rateLimit };
        }
        route.failure.value = {
          rateLimit,
          url,
          mode,
          index,
          queue,
          message: error instanceof Error ? error.message : t("common.error.page"),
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

  function retryNavigation(): void {
    const request = route.failure.value;
    if (request) {
      void navigate(request.url, request.mode, request.index, request.queue);
    }
  }

  function updateTitle(page: Page) {
    if (viewActive?.value === false) {
      return;
    }
    let title = page.title;
    if (page.kind === "catalog" || page.kind === "tags") {
      title = siteText(title);
    } else if (page.kind === "rate-limited") {
      title = t("navigation.limit.title");
    }
    document.title = title + " · Better EH";
  }

  function connectLifecycle() {
    watch(locale, () => {
      const page = route.page.value;
      if (page.kind !== "reader" && page.kind !== "gallery") {
        updateTitle(localPage(route.currentUrl.value) ?? page);
      }
    });
    const stopNavigation = () => {
      active?.abort();
      cancelLoadMore();
      pageEntrance?.cancel();
    };
    onMounted(() => {
      const local = localPage(route.currentUrl.value);
      if (local) {
        updateTitle(local);
      }
      showPageEntrance();
    });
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

  connectLifecycle();
  return { navigate, retryNavigation, cancelReaderSeek };
}
