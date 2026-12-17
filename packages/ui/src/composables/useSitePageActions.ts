import type { PageLoader, GalleryFavorite, GalleryPage, PageCache, SiteAdapter, TagChange } from "@better-eh/core";
import { t } from "../i18n";
import type { createNavigationState } from "./createNavigationState";
import type { useNavigationHistory } from "./useNavigationHistory";

/**
 * 管理当前站点的收藏、标签和评论操作，将写入结果同步到页面及历史快照。
 *
 * @param adapter 当前站点的适配器，用于识别同一画廊和收藏夹地址。
 * @param route 当前页面及刷新、保存状态。
 * @param loader 负责读写站点页面数据的加载器。
 * @param pageCache 站点页面缓存。
 * @param pageHistory 供回退使用的历史快照。
 * @return 更新收藏、提交标签和读取评论的方法。
 */
export function useSitePageActions(
  adapter: SiteAdapter,
  route: ReturnType<typeof createNavigationState>["route"],
  loader: Pick<
    PageLoader,
    | "load"
    | "updateGalleryFavorite"
    | "submitTagChange"
    | "loadComments"
    | "refreshGalleryComments"
    | "loadGalleryCommentTotal"
  >,
  pageCache: Pick<PageCache, "update">,
  pageHistory: Pick<ReturnType<typeof useNavigationHistory>, "updateGalleryFavorite" | "clearCatalogs">,
) {
  async function updateGalleryFavorite(gallery: GalleryPage): Promise<GalleryFavorite> {
    const favorite = await loader.updateGalleryFavorite(gallery);
    const url = new URL(gallery.href);
    const group = adapter.pageCacheGroup(url).key;
    const matchesGallery = (href: string) => adapter.pageCacheGroup(new URL(href)).key === group;
    // 同一个画廊的缩略图分页和历史快照都应显示最新收藏状态。
    pageCache.update("gallery", (entry) =>
      entry.page.kind === "gallery" && matchesGallery(entry.url)
        ? { ...entry, page: { ...entry.page, favorite, favoriteNeedsRefresh: false } }
        : entry,
    );
    pageHistory.updateGalleryFavorite(matchesGallery, favorite);
    if (route.page.value.kind === "gallery" && matchesGallery(route.page.value.href)) {
      route.page.value = { ...route.page.value, favorite, favoriteNeedsRefresh: false };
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

  const tagsHref = adapter
    .navigation?.(new URL(route.currentUrl.value))
    .find((item) => item.id === "tags" && !item.native)?.href;
  async function loadTagGroup(href: string, signal: AbortSignal) {
    const entry = await loader.load(href, signal, true);
    if (entry.page.kind !== "tags") {
      throw new Error(t("tags.list.signIn"));
    }
    const group = entry.page;
    return {
      group,
      async save(change: TagChange) {
        if (route.savingTags.value) {
          throw new Error(t("tags.editor.busy"));
        }
        route.savingTags.value = true;
        try {
          await loader.submitTagChange(href, group, change);
          pageHistory.clearCatalogs();
        } finally {
          route.savingTags.value = false;
        }
      },
    };
  }

  async function commitTagChange(change: TagChange): Promise<void> {
    const current = route.page.value;
    if (current.kind !== "tags") {
      return;
    }
    if (route.refreshing.value || route.savingTags.value) {
      throw new Error(t("common.error.busy"));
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

  return {
    tagsHref,
    loadTagGroup,
    updateGalleryFavorite,
    commitTagChange,
    loadGalleryComments: loader.loadComments,
    refreshGalleryComments: loader.refreshGalleryComments,
    loadGalleryCommentTotal: adapter.galleryCommentsUrl ? loader.loadGalleryCommentTotal : undefined,
  };
}
