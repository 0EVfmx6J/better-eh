import { useTimeoutFn } from "@vueuse/core";
import { storeToRefs } from "pinia";
import { computed, nextTick, shallowRef, watch, type Ref } from "vue";
import type { ReadingGallery, ReadingLibraryRemoval, ReadingLibraryWriteResult, SiteAdapter } from "@better-eh/core";
import type GalleryActionSheet from "../components/GalleryActionSheet.vue";
import { useReadingLibraryStore } from "../stores/reading-library";
import { getBookmarkOrigin } from "../utils/flight-geometry";
import { readerPageFrames } from "../utils/reader-frames";
import { librarySections } from "../utils/reading-library-route";
import type { LibrarySection } from "../utils/types/reading-library-route";
import { useBookmarkFlight } from "./useBookmarkFlight";
import type { useNavigation } from "./useNavigation";

interface GalleryLibraryOptions {
  /**
   * 适配当前站点链接、页面和接口的对象。
   */
  adapter: SiteAdapter;
  /**
   * 列出当前站点可以访问的导航入口。
   */
  navigation: ReturnType<typeof useNavigation>;
  /**
   * 承载 Better EH 内容的滚动根节点。
   */
  app: Readonly<Ref<HTMLElement | null>>;
  /**
   * 当前窗口是否采用桌面布局。
   */
  desktop: Readonly<Ref<boolean>>;
  /**
   * 是否应减少回弹、滚动或飞入动画。
   */
  reducedMotion: Readonly<Ref<boolean>>;
}

interface CardAction {
  /**
   * 对应的画廊信息或返回详情页的地址。
   */
  gallery: ReadingGallery;
  /**
   * 触发当前操作的元素，关闭后可归还焦点。
   */
  trigger: HTMLElement;
  /**
   * 指明操作或当前页面所属的阅读库分组。
   */
  section?: LibrarySection;
}

interface LibraryNotice {
  /**
   * 这段内容应显示的文字。
   */
  text: string;
  /**
   * 原站确认的收藏状态。
   */
  saved?: boolean;
  /**
   * 这条提示是否表示先前操作失败。
   */
  failed?: boolean;
}

interface PendingRemoval {
  /**
   * 此次要写入持久化存储的修改。
   */
  change: ReadingLibraryRemoval;
  /**
   * 触发当前操作的元素，关闭后可归还焦点。
   */
  trigger?: HTMLElement;
  /**
   * 界面显示的标题。
   */
  title?: string;
}

const removalMessages = {
  "remove-from-later": "已从稍后阅读移除",
  "remove-from-history": "已删除这条浏览历史",
  "remove-many": "已删除所选记录",
} satisfies Record<ReadingLibraryRemoval["type"], string>;

/**
 * 从一次操作的逐项回执生成失败或部分完成的提示。
 *
 * @param result 当前操作的回执。
 * @return 方便用户判断哪些操作需要重试的文字。
 */
function writeFeedback(result: ReadingLibraryWriteResult | undefined): string {
  if (!result?.items.size) {
    return "操作失败，请重试。";
  }
  const statuses = [...result.items.values()];
  const counts = [
    ["applied", "已完成"],
    ["conflict", "存在冲突"],
    ["unknown", "未确认"],
    ["unsent", "未发送"],
    ["failed", "本地保存失败"],
  ] as const;
  return (
    counts
      .flatMap(([status, label]) => {
        const count = statuses.filter((value) => value === status).length;
        return count ? [`${count} 项${label}`] : [];
      })
      .join("，") + "。"
  );
}

/**
 * 把阅读历史、稍后阅读和删除或批量保存的操作接到画廊界面。
 *
 * @param options 阅读库所需的站点、导航和界面选项，字段说明见 GalleryLibraryOptions。
 * @return 当前画廊的阅读状态、列表信息和本地阅读库操作。
 */
export function useGalleryLibrary({ adapter, navigation, app, desktop, reducedMotion }: GalleryLibraryOptions) {
  const {
    activeReader: reader,
    currentUrl,
    readerGalleryUrl,
    page,
    readerChapter,
    readerIndex,
    readerSections,
    readingQueue,
    startReadingQueue,
  } = navigation;
  const readingLibrary = useReadingLibraryStore();
  const { library, savingLibrary, bookmarksBusy, historyByGalleryHref, progressByGalleryHref, savedGalleryUrls } =
    storeToRefs(readingLibrary);
  const { changeLibrary } = readingLibrary;
  const selectingGalleries = shallowRef(false);
  const cardActionSheet = shallowRef<CardAction>();
  const cardActionDialog = shallowRef<InstanceType<typeof GalleryActionSheet> | null>(null);
  let cardActionTrigger: HTMLElement | undefined;
  const libraryNotice = shallowRef<LibraryNotice>();
  const { start: startLibraryNotice, stop: stopLibraryNotice } = useTimeoutFn(
    () => (libraryNotice.value = undefined),
    4800,
    { immediate: false },
  );
  const bookmarkFlight = useBookmarkFlight(app, reducedMotion);
  const pendingRemoval = shallowRef<PendingRemoval>();
  const removalError = shallowRef("");
  const removalDialog = computed(() => {
    const request = pendingRemoval.value;
    if (!request) {
      return undefined;
    }
    if (request.change.type === "remove-many") {
      const section = librarySections[request.change.section];
      return {
        title: `从${section}批量删除？`,
        message: `将从${section}移除所选的 ${request.change.hrefs.length} 条记录。`,
        confirmLabel: "确认删除",
      };
    }
    const section = request.change.type === "remove-from-history" ? librarySections.history : librarySections.later;
    return {
      title: `从${section}移除？`,
      message: `将从${section}移除《${request.title}》。`,
      confirmLabel: "确认删除",
    };
  });

  const derived = createGalleryLists();
  const { readingGallery, cardRemovalSection } = derived;

  function watchLibrary() {
    watch(currentUrl, () => {
      selectingGalleries.value = false;
      pendingRemoval.value = undefined;
      cardActionSheet.value = undefined;
      cardActionTrigger = undefined;
      libraryNotice.value = undefined;
      stopLibraryNotice();
      bookmarkFlight.cancel();
    });

    watch(
      [currentUrl, readerIndex, navigation.restoringReader],
      () => {
        // 历史页挂载后还可能在校正位置，等它稳定再保存进度。
        if (navigation.restoringReader.value) {
          return;
        }
        const gallery = readingGallery.value;
        if (!gallery) {
          return;
        }
        const section = readerSections.value.find(({ chapter }) => chapter === readerChapter.value);
        const frames = section && readerPageFrames(section.page, section.url);
        const frame = frames?.find(({ index }) => index === readerIndex.value);
        const progress = frame ? { href: frame.href, index: frame.index } : undefined;
        void changeLibrary({ type: "visit", gallery, progress });
      },
      { immediate: true, flush: "post" },
    );

    watch(desktop, (wide) => {
      if (wide) {
        closeCardActionSheet();
      }
    });
  }

  function createGalleryLists() {
    const readingGallery = computed<ReadingGallery | undefined>(() => {
      const current = page.value;
      if (current.kind === "gallery") {
        const { href, cover, pages, title } = current;
        return { href: galleryKey(href), cover, pages, title };
      }
      if (reader.value) {
        const queued = readingQueue.value?.[readerChapter.value];
        if (queued) {
          return { ...queued, pages: reader.value.total || queued.pages };
        }
        const href = readerGalleryUrl(reader.value);
        if (href) {
          return { href: galleryKey(href), title: reader.value.title, pages: reader.value.total };
        }
      }
      return undefined;
    });
    const galleryProgress = computed(() => {
      if (page.value.kind !== "gallery" || !readingGallery.value) {
        return undefined;
      }
      const progress = progressByGalleryHref.value[readingGallery.value.href];
      return progress && progress.index > 1 ? progress : undefined;
    });

    const savedForLater = computed(() => savedGalleryUrls.value.has(readingGallery.value?.href ?? ""));
    const cardRemovalSection = computed<LibrarySection | undefined>(() => {
      const sheet = cardActionSheet.value;
      if (!sheet) {
        return undefined;
      }
      return sheet.section ?? (savedGalleryUrls.value.has(galleryKey(sheet.gallery.href)) ? "later" : undefined);
    });
    const catalogLists = computed(() => {
      const current = page.value;
      if (current.kind !== "catalog") {
        return { items: [] };
      }
      const historyByHref = historyByGalleryHref.value;
      const progressByHref = progressByGalleryHref.value;
      const hasProgress = Object.keys(progressByHref).length > 0;
      const withProgress = (items: typeof current.items) => {
        if (!hasProgress) {
          return items;
        }
        return items.map((item) => {
          const href = galleryKey(item.href);
          const progress = progressByHref[href];
          if (!progress) {
            return item;
          }
          return {
            ...item,
            pages: item.pages || historyByHref.get(href)?.gallery.pages || 0,
            progressIndex: progress.index,
          };
        });
      };
      const featured = current.featured;
      return {
        items: withProgress(current.items),
        featured: featured && { ...featured, items: withProgress(featured.items) },
      };
    });
    const savedCatalogHrefs = computed(() => {
      const saved = savedGalleryUrls.value;
      if (!saved.size) {
        return new Set<string>();
      }
      const { items, featured } = catalogLists.value;
      const galleries = featured ? [...featured.items, ...items] : items;
      return new Set(galleries.filter((item) => saved.has(galleryKey(item.href))).map((item) => item.href));
    });
    const readerTotal = computed(() => {
      if (!reader.value) {
        return 0;
      }
      const href = readingGallery.value?.href;
      return (
        reader.value.total ||
        readingGallery.value?.pages ||
        (href && historyByGalleryHref.value.get(href)?.gallery.pages) ||
        0
      );
    });
    return {
      readingGallery,
      readerTotal,
      galleryProgress,
      savedForLater,
      cardRemovalSection,
      catalogLists,
      savedCatalogHrefs,
    };
  }

  function galleryKey(href: string): string {
    const url = new URL(href);
    return adapter.canonicalGalleryUrl?.(url) ?? url.href;
  }

  function requestRemoval(change: ReadingLibraryRemoval, source: EventTarget | null, title?: string): void {
    if (savingLibrary.value || pendingRemoval.value) {
      return;
    }
    const trigger = source instanceof HTMLElement ? source : undefined;
    libraryNotice.value = undefined;
    stopLibraryNotice();
    removalError.value = "";
    pendingRemoval.value = { change, trigger, title };
  }

  async function closeRemoval(): Promise<void> {
    const trigger = pendingRemoval.value?.trigger;
    const url = currentUrl.value;
    pendingRemoval.value = undefined;
    await nextTick();
    if (url !== currentUrl.value) {
      return;
    }
    const focusTarget = trigger?.isConnected ? trigger : app.value?.querySelector<HTMLElement>(".catalog-title h1");
    focusTarget?.focus({ preventScroll: true });
  }

  async function confirmRemoval(): Promise<void> {
    const request = pendingRemoval.value;
    if (!request || savingLibrary.value) {
      return;
    }
    removalError.value = "";
    const result = await changeLibrary(request.change);
    if (pendingRemoval.value !== request) {
      return;
    }
    const hrefs = request.change.type === "remove-many" ? request.change.hrefs : [request.change.href];
    const remaining = hrefs.filter((href) => result?.items.get(href) !== "applied");
    if (remaining.length) {
      removalError.value = writeFeedback(result);
      if (request.change.type === "remove-many" && remaining.length < hrefs.length) {
        pendingRemoval.value = { ...request, change: { ...request.change, hrefs: remaining } };
      }
      return;
    }
    const url = currentUrl.value;
    if (request.change.type === "remove-many") {
      selectingGalleries.value = false;
    }
    await closeRemoval();
    if (currentUrl.value !== url) {
      return;
    }
    libraryNotice.value = { text: removalMessages[request.change.type] };
    startLibraryNotice();
  }

  function openCardActionSheet(event: MouseEvent, gallery: ReadingGallery, section?: LibrarySection): void {
    if (bookmarksBusy.value || !(event.currentTarget instanceof HTMLElement)) {
      return;
    }
    cardActionTrigger = event.currentTarget;
    cardActionSheet.value = { gallery, trigger: cardActionTrigger, section };
  }

  function closeCardActionSheet(): void {
    cardActionSheet.value = undefined;
  }

  function restoreCardActionFocus(): void {
    if (cardActionSheet.value) {
      return;
    }
    if (!pendingRemoval.value) {
      cardActionTrigger?.focus({ preventScroll: true });
    }
    cardActionTrigger = undefined;
  }

  function submitCardAction(event: MouseEvent): void {
    const selection = cardActionSheet.value;
    if (!selection) {
      return;
    }
    const section = cardRemovalSection.value;
    closeCardActionSheet();
    if (section) {
      cardActionDialog.value?.closeDialog();
      const type = section === "history" ? "remove-from-history" : "remove-from-later";
      const href = selection.section ? selection.gallery.href : galleryKey(selection.gallery.href);
      requestRemoval({ type, href }, selection.trigger, selection.gallery.title);
      return;
    }
    const start = getBookmarkOrigin(event.currentTarget);
    cardActionDialog.value?.closeDialog();
    void toggleReadLater(selection.trigger, selection.gallery, start);
  }

  async function showBookmarkResult(
    saved: boolean,
    start: ReturnType<typeof getBookmarkOrigin>,
    options: {
      /**
       * 本次是否在处理多个画廊。
       */
      batch?: boolean;
      /**
       * 此次操作是否真正增加了新的记录。
       */
      added?: boolean;
      // 保存失败或部分成功时的逐项反馈。
      message?: string;
    } = {},
  ): Promise<void> {
    const { batch, added = saved, message } = options;
    const flewToSidebar = added && bookmarkFlight.fly(start, bookmarkFlight.sidebarDestination());
    if (flewToSidebar && !batch) {
      return;
    }

    libraryNotice.value = saved
      ? { text: batch ? "所选画廊已在稍后阅读" : "已加入稍后阅读", saved: true }
      : { text: message ?? "保存失败，请重试", failed: true };
    const notice = libraryNotice.value;
    startLibraryNotice();
    if (!added || flewToSidebar) {
      return;
    }

    await nextTick();
    if (libraryNotice.value === notice) {
      bookmarkFlight.flyToNotice(start);
    }
  }

  async function toggleReadLater(
    source: EventTarget | null,
    gallery: ReadingGallery | undefined,
    start = getBookmarkOrigin(source),
  ) {
    if (!gallery || bookmarksBusy.value) {
      return;
    }
    const { title, cover, pages } = gallery;
    const href = galleryKey(gallery.href);
    if (savedGalleryUrls.value.has(href)) {
      requestRemoval({ type: "remove-from-later", href }, source, title);
      return;
    }
    libraryNotice.value = undefined;
    stopLibraryNotice();
    bookmarkFlight.cancel();
    const url = currentUrl.value;
    const result = await changeLibrary({ type: "save-for-later", gallery: { href, title, cover, pages } });
    if (url === currentUrl.value) {
      await showBookmarkResult(result?.items.get(href) === "applied", start, { message: writeFeedback(result) });
    }
  }

  async function saveSelectedForLater(
    items: readonly ReadingGallery[],
    event: MouseEvent,
    deselect: (hrefs: readonly string[]) => void,
  ): Promise<void> {
    if (bookmarksBusy.value || !items.length) {
      return;
    }
    const start = getBookmarkOrigin(event.currentTarget);
    const url = currentUrl.value;
    libraryNotice.value = undefined;
    stopLibraryNotice();
    bookmarkFlight.cancel();
    const galleries = items.map(({ href, title, cover, pages }) => ({ href: galleryKey(href), title, cover, pages }));
    const hasNewGallery = galleries.some(({ href }) => !savedGalleryUrls.value.has(href));
    const result = await changeLibrary({ type: "save-many-for-later", galleries });
    const completed = items.filter(({ href }) => result?.items.get(galleryKey(href)) === "applied");
    if (url !== currentUrl.value) {
      return;
    }
    const saved = completed.length === items.length;
    if (saved) {
      selectingGalleries.value = false;
      await nextTick();
      if (url !== currentUrl.value) {
        return;
      }
      app.value?.querySelector<HTMLElement>(".catalog-title h1")?.focus({ preventScroll: true });
    }
    if (!saved) {
      deselect(completed.map(({ href }) => href));
    }
    await showBookmarkResult(saved, start, {
      batch: true,
      added: saved && hasNewGallery,
      message: writeFeedback(result),
    });
  }

  function readAll(): void {
    const chapters = new Map<string, ReadingGallery>();
    for (const { gallery } of library.value.later) {
      const href = galleryKey(gallery.href);
      if (!chapters.has(href)) {
        chapters.set(href, { ...gallery, href });
      }
    }
    void startReadingQueue([...chapters.values()]);
  }

  watchLibrary();
  function dialogActions() {
    return {
      openCardActionSheet,
      removalDialog,
      removalError,
      requestRemoval,
      closeRemoval,
      confirmRemoval,
      cardActionDialog,
      bookmarkFlightElement: bookmarkFlight.token,
      bookmarkNoticeDestination: bookmarkFlight.noticeDestination,
    };
  }

  return {
    ...derived,
    selectingGalleries,
    cardActionSheet,
    closeCardActionSheet,
    restoreCardActionFocus,
    submitCardAction,
    ...dialogActions(),
    libraryNotice,
    stopLibraryNotice,
    startLibraryNotice,
    toggleReadLater,
    saveSelectedForLater,
    readAll,
  };
}
