import { computed, shallowRef, useTemplateRef, watch, type Ref } from "vue";
import type { SiteAdapter, SiteNavigationItem } from "@better-eh/core";
import type SiteMenu from "../components/SiteMenu.vue";
import { isPrimaryClick } from "../utils/is-primary-click";
import { librarySections, libraryUrl } from "../utils/reading-library-route";
import type { useGalleryLibrary } from "./useGalleryLibrary";
import type { useNavigation } from "./useNavigation";
import type { useReader } from "./useReader";

/**
 * 生成应用导航链接，处理菜单、刷新和返回操作。
 *
 * @param navigation 当前应用的路由、画廊和阅读器状态。
 * @param readerUi 阅读器的正文帧和正在显示的帧索引。
 * @param library 本地阅读库提供的当前画廊和续读位置。
 * @param adapter 当前站点使用的适配器。
 * @param getNativeLink 取得将站内地址转换成原站入口的函数。
 * @param desktopNavigation 是否按桌面宽度显示导航。
 * @param readLibrary 要求本地阅读库重新从持久化存储读取。
 * @param activate 拦截普通点击并在应用内打开目标地址。
 * @return 当前站点链接和处理点击、返回、刷新及菜单的入口。
 */
export function useAppRouting(
  navigation: ReturnType<typeof useNavigation>,
  readerUi: Pick<ReturnType<typeof useReader>, "readerFrames" | "activeFramePosition">,
  library: Pick<ReturnType<typeof useGalleryLibrary>, "readingGallery" | "galleryProgress">,
  adapter: SiteAdapter,
  getNativeLink: () => ((href: string) => string) | undefined,
  desktopNavigation: Readonly<Ref<boolean>>,
  readLibrary: () => Promise<void>,
  activate: (event: MouseEvent, url: string | undefined) => void,
) {
  const { page, currentUrl, navigationState, readingQueue, navigate, activeReader: reader } = navigation;
  const { readerFrames, activeFramePosition } = readerUi;
  const { galleryProgress, readingGallery } = library;
  const siteMenu = useTemplateRef<InstanceType<typeof SiteMenu>>("siteMenu");
  const menuOpen = shallowRef(false);
  const links = createLinks();

  function createLinks() {
    const activeUrl = computed(() => new URL(currentUrl.value));
    const home = computed(() => adapter.home(activeUrl.value));
    const nativeHref = computed(() =>
      page.value.kind === "library"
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
        { id: "history", label: librarySections.history, href: libraryUrl(home.value, "history") },
        { id: "later", label: librarySections.later, href: libraryUrl(home.value, "later") },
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
      const current = page.value;
      if (current.kind !== "reader" && current.kind !== "gallery") {
        return undefined;
      }

      const state = navigationState();
      const previous = state?.previousUrl;
      if (current.kind === "gallery") {
        return { href: previous ?? home.value, label: "返回", useHistory: Boolean(state?.betterEh) };
      }

      if (readingQueue.value) {
        return {
          href: libraryUrl(home.value, "later"),
          label: "返回稍后阅读",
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
          return { href: previous, label: "返回画廊", useHistory: true };
        }
      }
      return { href: gallery ?? home.value, label: gallery ? "返回画廊" : "返回首页", useHistory: false };
    });
    return { activeUrl, home, nativeHref, navigationItems, galleryReadHref, back };
  }

  function watchMenu() {
    watch(
      () => page.value.kind,
      (kind) => {
        if (kind === "reader") {
          closeSiteMenu();
        }
      },
      { immediate: true },
    );
    watch(desktopNavigation, (wide) => {
      if (wide) {
        closeSiteMenu();
      }
    });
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

  function openSiteMenu(): void {
    const dialog = siteMenu.value?.dialog;
    if (!dialog || dialog.open) {
      return;
    }
    dialog.showModal();
    menuOpen.value = true;
  }

  function closeSiteMenu(): void {
    siteMenu.value?.dialog?.close();
    menuOpen.value = false;
  }

  function selectSection(event: MouseEvent, item: SiteNavigationItem): void {
    if (!isPrimaryClick(event)) {
      return;
    }
    closeSiteMenu();
    if (!item.native) {
      activate(event, item.href);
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
    if (destination.useHistory) {
      history.back();
    } else {
      void navigate(destination.href, "replace");
    }
  }
  watchMenu();
  return {
    ...links,
    menuOpen,
    refreshPage,
    refreshFromTop,
    openCommentLink,
    startGalleryReading,
    openSiteMenu,
    closeSiteMenu,
    selectSection,
    goBack,
  };
}
