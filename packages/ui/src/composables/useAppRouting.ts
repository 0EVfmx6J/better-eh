import { computed } from "vue";
import type { SiteAdapter, SiteNavigationItem } from "@better-eh/core";
import { t } from "../i18n";
import { usePreferencesStore } from "../stores/preferences";
import { isPrimaryClick } from "../utils/is-primary-click";
import { librarySections, libraryUrl } from "../utils/reading-library-route";
import { syncSettingsUrl } from "../utils/sync-settings-route";
import type { useGalleryLibrary } from "./useGalleryLibrary";
import type { useNavigation } from "./useNavigation";
import type { useReader } from "./useReader";

/**
 * 生成应用导航链接，处理刷新、返回和进入阅读器。
 *
 * @param navigation 当前应用的路由、画廊和阅读器状态。
 * @param readerUi 阅读器的正文帧和正在显示的帧索引。
 * @param library 本地阅读库提供的当前画廊和续读位置。
 * @param adapter 当前站点使用的适配器。
 * @param getNativeLink 取得将站内地址转换成原站入口的函数。
 * @param readLibrary 要求本地阅读库重新从持久化存储读取。
 * @param activate 拦截普通点击并在应用内打开目标地址。
 * @param canConfigureSync 当前设备是否支持保存同步设置。
 * @return 站点链接与页面导航操作。
 */
export function useAppRouting(
  navigation: ReturnType<typeof useNavigation>,
  readerUi: Pick<ReturnType<typeof useReader>, "readerFrames" | "activeFramePosition">,
  library: Pick<ReturnType<typeof useGalleryLibrary>, "readingGallery" | "galleryProgress">,
  adapter: SiteAdapter,
  getNativeLink: () => ((href: string) => string) | undefined,
  readLibrary: () => Promise<void>,
  activate: (event: MouseEvent, url: string | undefined) => void,
  canConfigureSync: () => boolean,
) {
  const { page, currentUrl, readNavigationState, readingQueue, navigate, activeReader: reader } = navigation;
  const { readerFrames, activeFramePosition } = readerUi;
  const { galleryProgress, readingGallery } = library;
  const preferences = usePreferencesStore();
  const links = createLinks();

  function createLinks() {
    const activeUrl = computed(() => new URL(currentUrl.value));
    const home = computed(() => adapter.home(activeUrl.value));
    const nativeHref = computed(() =>
      page.value.kind === "library" ||
      page.value.kind === "preferences" ||
      page.value.kind === "sync-settings" ||
      page.value.kind === "books"
        ? undefined
        : getNativeLink()?.(readerFrames.value[activeFramePosition.value]?.href ?? currentUrl.value),
    );
    const navigationItems = computed<SiteNavigationItem[]>(() => {
      const nativeLink = getNativeLink();
      return [
        ...(adapter.navigation?.(activeUrl.value) ?? []).map((item) =>
          item.native && nativeLink && new URL(item.href).origin === activeUrl.value.origin
            ? { ...item, href: nativeLink(item.href) }
            : item,
        ),
        { id: "history", label: t(librarySections.history), href: libraryUrl(home.value, "history") },
        { id: "later", label: t(librarySections.later), href: libraryUrl(home.value, "later") },
        ...(navigation.bookCache
          ? [{ id: "books", label: t("cache.library.title"), href: new URL("#better-eh-books", home.value).href }]
          : []),
        {
          id: "preferences",
          label: t("settings.general.title"),
          href: new URL("#better-eh-settings", home.value).href,
        },
        ...(canConfigureSync()
          ? [{ id: "sync-settings", label: t("sync.settings.title"), href: syncSettingsUrl(home.value) }]
          : []),
      ];
    });
    const galleryReadHref = computed(() => {
      const current = page.value;
      if (current.kind !== "gallery") {
        return undefined;
      }
      const thumbnails = current.thumbnails;
      return (
        adapter.readerPageUrl?.(new URL(current.href), 1) ??
        (galleryProgress.value ? thumbnails.find((thumb) => thumb.index === 1)?.href : thumbnails[0]?.href)
      );
    });
    const back = computed(() => {
      // 首页是导航起点。直接打开其他页面时，用首页兜底，避免退出当前站点。
      if (currentUrl.value === home.value) {
        return undefined;
      }
      const state = readNavigationState();
      const previous = state?.betterEh ? state.previousUrl : undefined;
      if (page.value.kind !== "reader") {
        return { href: previous ?? home.value, label: t("navigation.back.default"), useHistory: Boolean(previous) };
      }

      if (readingQueue.value) {
        return {
          href: libraryUrl(home.value, "later"),
          label: t("navigation.back.later"),
          useHistory: state?.previousKind === "library",
        };
      }
      const gallery = reader.value?.gallery;
      if (previous && state?.previousKind === "gallery") {
        const previousGallery = new URL(previous);
        const galleryUrl = gallery && new URL(gallery);
        if (
          !galleryUrl ||
          (previousGallery.origin === galleryUrl.origin &&
            previousGallery.pathname.replace(/\/$/, "") === galleryUrl.pathname.replace(/\/$/, ""))
        ) {
          return { href: previous, label: t("navigation.back.gallery"), useHistory: true };
        }
      }
      return {
        href: gallery ?? home.value,
        label: gallery ? t("navigation.back.gallery") : t("navigation.back.home"),
        useHistory: false,
      };
    });
    return { activeUrl, home, nativeHref, navigationItems, galleryReadHref, back };
  }

  function refreshPage(): Promise<void> {
    if (page.value.kind === "library") {
      return readLibrary();
    }
    return navigate(currentUrl.value, "refresh");
  }

  function refreshFromTop(): Promise<void> {
    const first = readerFrames.value[0];
    if (!reader.value || !first) {
      return refreshPage();
    }
    const chapters = readingQueue.value;
    return navigate(first.href, "refresh", undefined, chapters && { chapters, chapter: first.chapter });
  }

  function openCommentLink(event: MouseEvent, href: string): void {
    const url = new URL(href);
    const { kind } = adapter.pageCacheGroup(url);
    if (!url.hash && (kind === "gallery" || kind === "reader")) {
      activate(event, href);
    }
  }

  function startGalleryReading(event: MouseEvent): void {
    if (links.galleryReadHref.value) {
      activate(event, links.galleryReadHref.value);
    } else {
      void navigate(readingGallery.value?.href, "gallery-start");
    }
  }

  function goBack(event: MouseEvent) {
    const destination = links.back.value;
    if (!destination || !isPrimaryClick(event)) {
      return;
    }
    event.preventDefault();
    if (location.href !== currentUrl.value) {
      return;
    }
    if (reader.value && !readingQueue.value && preferences.options.returnToPage && reader.value.gallery) {
      navigation.galleryTarget.value = { href: destination.href, index: navigation.readerIndex.value };
    }
    if (destination.useHistory) {
      history.back();
    } else {
      void navigate(destination.href, "replace");
    }
  }
  return {
    ...links,
    refreshPage,
    refreshFromTop,
    openCommentLink,
    startGalleryReading,
    goBack,
  };
}
