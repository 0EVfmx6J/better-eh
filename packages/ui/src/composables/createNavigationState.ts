import { computed, ref, shallowRef, type Ref } from "vue";
import type { InitialPage, RateLimit, SiteAdapter } from "@better-eh/core";
import type ReaderPages from "../components/ReaderPages.vue";
import { resolveLocalPage } from "../routing/resolveLocalPage";
import { readNavigationState } from "../utils/navigation-history";
import { firstReaderIndex, queuedReaderPage } from "../utils/reader-frames";
import type { GalleryScrollAnchor } from "../utils/types/gallery-scroll";
import type { Page, QueuePosition } from "../utils/types/navigation-history";
import type { ReaderHistoryAnchor, ReaderSection } from "../utils/types/reader-frames";
import type { NavigationMode } from "./types/navigation";

/**
 * 保存换页和连续加载共用的当前页面、请求状态与阅读位置。
 *
 * @param adapter 当前站点使用的适配器。
 * @param initialPage 挂载时已解析好的首屏数据或限流状态。
 * @param initialUrl 首屏数据对应的地址。
 * @return 共享的路由状态、阅读位置和本地页解析入口。
 */
export function createNavigationState(adapter: SiteAdapter, initialPage: InitialPage, initialUrl: string) {
  const currentUrl = ref(initialUrl);
  function localPage(url: string): Page | undefined {
    return resolveLocalPage(adapter, url);
  }
  const initialQueue = initialPage.kind === "reader" ? readNavigationState()?.readingQueue : undefined;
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
       * 原站限流时保留截止时间，便于界面动态显示剩余时间。
       */
      rateLimit?: RateLimit;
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
    galleryTarget: shallowRef<Pick<ReaderHistoryAnchor, "href" | "index">>(),
    galleryRestoration: shallowRef<GalleryScrollAnchor>(),
  };
  return { route, reader: createReaderState(page, initialPage, initialUrl, initialQueue), localPage };
}

function createReaderState(
  page: Ref<Page>,
  initialPage: InitialPage,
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
    readerPages: shallowRef<Pick<
      InstanceType<typeof ReaderPages>,
      "scrollToPage" | "captureHistoryAnchor" | "restoreHistoryAnchor"
    > | null>(null),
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
