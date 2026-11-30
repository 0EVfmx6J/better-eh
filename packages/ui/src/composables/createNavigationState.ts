import { computed, ref, shallowRef, type Ref } from "vue";
import type { SiteAdapter, SitePage } from "@better-eh/core";
import type ReaderPages from "../components/ReaderPages.vue";
import type { GalleryScrollAnchor } from "../utils/gallery-scroll";
import { firstReaderIndex, queuedReaderPage, readerHasNext, type ReaderSection } from "../utils/reader-frames";
import { libraryPage, type LibraryPage } from "../utils/reading-library-route";
import { navigationState, type QueuePosition } from "./useNavigationHistory";

/**
 * 区分需要新增历史、恢复旧访问、刷新或在阅读器内移动的导航方式。
 */
export type NavigationMode =
  | "push"
  | "pop"
  | "replace"
  | "refresh"
  | "reader-start"
  | "gallery-start"
  | "reader-seek"
  | "queue-start"
  | "queue-chapter";

/**
 * 当前站点的页面，或脚本本地的阅读库页面。
 */
export type Page = SitePage | LibraryPage;

/**
 * 请求切换页面或定位阅读位置。
 *
 * @param url 目标地址，缺失时不执行导航。
 * @param mode 导航方式，默认新增一条浏览器历史。
 * @param index 跳页时的目标页码。
 * @param queue 需要切换到的阅读队列和章节。
 * @param source 触发导航的元素，保存滚动位置时优先以它为锚点。
 * @return 导航处理结束时完成的 Promise。
 */
export type Navigate = (
  url: string | undefined,
  mode?: NavigationMode,
  index?: number,
  queue?: QueuePosition,
  source?: EventTarget | null,
) => Promise<void>;

/**
 * 保存换页和连续加载共用的当前页面、请求状态与阅读位置。
 *
 * @param adapter 当前站点使用的适配器。
 * @param initialPage 挂载时已解析好的首屏数据。
 * @param initialUrl 首屏数据对应的地址。
 * @return 共享的路由状态、阅读位置和本地页解析入口。
 */
export function createNavigationState(adapter: SiteAdapter, initialPage: SitePage, initialUrl: string) {
  const currentUrl = ref(initialUrl);
  const localPage = (url: string) => libraryPage(url, adapter.home(new URL(url)));
  const initialQueue = initialPage.kind === "reader" ? navigationState()?.readingQueue : undefined;
  const initialChapter = initialQueue?.chapters[initialQueue.chapter];
  const page = shallowRef<Page>(
    localPage(initialUrl) ??
      (initialPage.kind === "reader" ? queuedReaderPage(initialPage, initialChapter) : initialPage),
  );
  const route = {
    currentUrl,
    page,
    pending: ref<string>(),
    failure: shallowRef<{
      /**
       * 用于读取或恢复该记录的页面地址。
       */
      url: string;
      /**
       * 操作失败或需要确认时显示的详细说明。
       */
      message: string;
      /**
       * 发生错误时记录的导航模式，用于精确重试。
       */
      mode: NavigationMode;
      /**
       * 从 1 开始的正文页码。
       */
      index?: number;
      /**
       * 请求要继续使用的阅读队列及章节位置。
       */
      queue?: QueuePosition;
    }>(),
    refreshing: ref(false),
    returningToStart: ref(false),
    seekingReader: ref(false),
    restoringReader: ref(false),
    savingTags: ref(false),
    galleryRestoration: shallowRef<GalleryScrollAnchor>(),
  };
  return { route, reader: createReaderState(page, initialPage, initialUrl, initialQueue), localPage };
}

function createReaderState(
  page: Ref<Page>,
  initialPage: SitePage,
  initialUrl: string,
  initialQueue: QueuePosition | undefined,
) {
  const readingQueue = shallowRef(initialQueue?.chapters);
  const readerChapter = ref(initialQueue?.chapter ?? 0);
  const tailChapter = ref(readerChapter.value);
  const tailUrl = ref(initialUrl);
  const earlierSections = shallowRef<readonly ReaderSection[]>([]);
  const readerSections = computed<ReaderSection[]>(() =>
    page.value.kind === "reader"
      ? [...earlierSections.value, { chapter: tailChapter.value, url: tailUrl.value, page: page.value }]
      : [],
  );
  const activeReader = computed(
    () => readerSections.value.find((section) => section.chapter === readerChapter.value)?.page,
  );
  const firstSection = computed(() => readerSections.value[0]);
  const previousChapter = computed(() => {
    const first = firstSection.value;
    return first && firstReaderIndex(first.page) === 1 ? readingQueue.value?.[first.chapter - 1] : undefined;
  });
  const nextChapter = computed(() => readingQueue.value?.[tailChapter.value + 1]);
  return {
    readerIndex: ref(initialPage.kind === "reader" ? initialPage.index : 0),
    readerRevision: ref(0),
    readerPages: shallowRef<InstanceType<typeof ReaderPages> | null>(null),
    readingQueue,
    readerChapter,
    tailChapter,
    tailUrl,
    earlierSections,
    readerSections,
    activeReader,
    firstSection,
    previousChapter,
    nextChapter,
  };
}

/**
 * 判断哪一侧可以继续加载，以及是否已经抵达末页。
 *
 * @param options 供分页计算读取的导航和阅读器状态。
 * @param viewActive 可选的增强界面活动状态。
 * @return 两端的加载状态、失败提示和可继续加载的计算结果。
 */
export function createPaginationState(
  { route, reader }: ReturnType<typeof createNavigationState>,
  viewActive?: Readonly<Ref<boolean>>,
) {
  const loadingMore = ref(false);
  const loadMoreFailure = shallowRef<string>();
  const loadingPrevious = ref(false);
  const loadPreviousFailure = shallowRef<string>();
  const hasMore = computed(() => {
    const current = route.page.value;
    if (current.kind === "reader") {
      return readerHasNext(current) || Boolean(reader.nextChapter.value);
    }
    return "next" in current && Boolean(current.next);
  });
  const reachedEnd = computed(() => {
    if (
      viewActive?.value === false ||
      hasMore.value ||
      route.pending.value ||
      route.failure.value ||
      loadMoreFailure.value
    ) {
      return false;
    }
    if (loadingMore.value || loadingPrevious.value) {
      return false;
    }
    const current = route.page.value;
    if (current.kind === "catalog") {
      return Boolean(current.items.length || current.featured?.items.length);
    }
    if (current.kind === "gallery") {
      return current.thumbnails.length > 0;
    }
    return (
      current.kind === "reader" && (!current.total || (current.frames?.at(-1)?.index ?? current.index) >= current.total)
    );
  });
  const canLoadNextPage = computed(() => {
    const current = route.page.value;
    return current.kind === "reader" ? readerHasNext(current) : hasMore.value;
  });
  const canLoadNextChapter = computed(
    () =>
      Boolean(reader.nextChapter.value) &&
      !canLoadNextPage.value &&
      reader.readerChapter.value === reader.tailChapter.value,
  );
  const hasPrevious = computed(() => {
    const first = reader.firstSection.value;
    if (!first) {
      return false;
    }
    return Boolean(
      reader.previousChapter.value ||
      (firstReaderIndex(first.page) > 1 && (first.page.previous || (reader.readingQueue.value && first.page.gallery))),
    );
  });
  return {
    loadingMore,
    loadMoreFailure,
    loadingPrevious,
    loadPreviousFailure,
    hasMore,
    reachedEnd,
    canLoadNextPage,
    canLoadNextChapter,
    hasPrevious,
  };
}
