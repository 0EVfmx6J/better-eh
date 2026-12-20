import { uniqBy } from "es-toolkit";
import {
  resolveHttpUrl,
  type CachedPage,
  type GalleryFavorite,
  type GalleryPage,
  type InitialPage,
  type PageEntry,
  type PageLoader,
  type SharedPageCache,
  type SiteAdapter,
  type SitePage,
  type TagChange,
  type TagsPage,
} from "@better-eh/core";
import { t } from "@better-eh/core/messages";
import type { createBookDatabase } from "../book-cache/database";
import { createRequestQueue } from "../request-queue";
import { createLocalPageCache } from "./local";
import { createPageOrigin } from "./origin";

function pageUrl(href: string): URL {
  const url = new URL(href, location.href);
  url.hash = "";
  return url;
}

/**
 * 提取不含收藏操作和会话状态的页面快照。
 *
 * @param options 已读取的页面及其地址。
 * @return 可持久化的详情或阅读页。
 */
export function pageSnapshot({ url, page }: PageEntry): CachedPage | undefined {
  if (page.kind === "reader") {
    return { url, page };
  }
  if (page.kind === "gallery") {
    return { url, page: { ...page, favorite: undefined, favoriteNeedsRefresh: undefined } };
  }
}

function restorePage(
  adapter: SiteAdapter,
  url: URL,
  entry: CachedPage,
  favorites: ReadonlyMap<string, GalleryFavorite | undefined>,
): PageEntry | undefined {
  const finalUrl = resolveHttpUrl(entry.url, url);
  if (!finalUrl || finalUrl.origin !== url.origin) {
    return undefined;
  }
  const group = adapter.pageCacheGroup(url);
  const finalGroup = adapter.pageCacheGroup(finalUrl);
  if (entry.page.kind !== group.kind || group.kind !== finalGroup.kind || group.key !== finalGroup.key) {
    return undefined;
  }
  if (entry.page.kind === "gallery") {
    return {
      url: finalUrl.href,
      page: { ...entry.page, favorite: favorites.get(group.key), favoriteNeedsRefresh: !favorites.has(group.key) },
    };
  }
  return { url: finalUrl.href, page: entry.page };
}

/**
 * 按站点限制串行读取页面，解析响应并复用已加载的内容。
 *
 * @param adapter 当前站点使用的适配器。
 * @param initialUrl 首屏数据对应的地址。
 * @param initialPage 挂载时已解析好的首屏数据或限流状态。
 * @param books 用户主动保存的本地整本缓存。
 * @param sharedCache 可选的跨设备详情和阅读页缓存。
 * @return 可读取同源页面、评论、收藏状态和标签变更的加载器。
 * @throws 首屏地址无法解析为有效 URL 时抛出。
 */
export function createPageLoader(
  adapter: SiteAdapter,
  initialUrl: string,
  initialPage: InitialPage,
  books?: ReturnType<typeof createBookDatabase>,
  sharedCache?: SharedPageCache,
): PageLoader {
  const cache = createLocalPageCache();
  const read = createPageOrigin(adapter, initialPage.kind === "rate-limited" ? initialPage.limit : undefined);
  const initial = pageUrl(initialUrl);
  const enqueue = createRequestQueue(1);
  const favorites = new Map<string, GalleryFavorite | undefined>();
  const refreshing = new Map<string, Promise<unknown>>();
  let tagWrite: Promise<TagsPage> | undefined;
  if (initialPage.kind !== "rate-limited") {
    remember(initial, { url: initialUrl, page: initialPage });
  }

  function trackRefresh<T>(key: string, task: Promise<T>): Promise<T> {
    refreshing.set(key, task);
    return task.finally(() => {
      if (refreshing.get(key) === task) {
        refreshing.delete(key);
      }
    });
  }

  function rememberFavorite(group: string, favorite: GalleryFavorite | undefined): void {
    favorites.delete(group);
    favorites.set(group, favorite);
    const oldest = favorites.keys().next();
    if (favorites.size > 48 && !oldest.done) {
      favorites.delete(oldest.value);
    }
    cache.update("gallery", (entry) =>
      entry.page.kind === "gallery" && adapter.pageCacheGroup(new URL(entry.url)).key === group
        ? { ...entry, page: { ...entry.page, favorite, favoriteNeedsRefresh: false } }
        : entry,
    );
  }

  function remember(url: URL, entry: PageEntry): void {
    const group = adapter.pageCacheGroup(url);
    if (entry.page.kind === "gallery") {
      rememberFavorite(group.key, entry.page.favorite);
    }
    cache.set(group, url.href, entry);
    if (sharedCache && group.kind === entry.page.kind) {
      const snapshot = pageSnapshot(entry);
      if (snapshot) {
        sharedCache.write(url, snapshot);
      }
    }
  }

  async function readShared(url: URL, kind: SitePage["kind"], signal: AbortSignal) {
    if (kind === "gallery" || kind === "reader") {
      const saved = await books?.readPage(url).catch(() => undefined);
      signal.throwIfAborted();
      const cached = saved ?? (await sharedCache?.read(url, signal).catch(() => undefined));
      signal.throwIfAborted();
      return cached && restorePage(adapter, url, cached, favorites);
    }
  }

  function load(href: string, signal: AbortSignal, refresh = false, priority = 1): Promise<PageEntry> {
    const url = pageUrl(href);
    if (url.origin !== location.origin) {
      return Promise.reject(new Error(t("site.access.useOriginal")));
    }
    const group = adapter.pageCacheGroup(url);
    const groupKey = group.kind + ":" + group.key;
    if (!refresh && !refreshing.has(groupKey) && !(tagWrite && (group.kind === "catalog" || group.kind === "tags"))) {
      const cached = cache.get(group, url.href);
      if (cached && !signal.aborted) {
        return Promise.resolve(cached);
      }
    }
    const task = enqueue(
      async () => {
        signal.throwIfAborted();
        const cached = cache.get(group, url.href);
        if (cached && !refresh) {
          return cached;
        }
        if (!refresh) {
          const shared = await readShared(url, group.kind, signal);
          if (shared) {
            cache.set(group, url.href, shared);
            return shared;
          }
        }
        const entry = await read(url, signal, refresh, (html, finalUrl) => {
          // 只在未挂载的片段里读取原站 HTML，不执行页面脚本。
          const template = document.createElement("template");
          template.innerHTML = html;
          const page = adapter.parse(template.content, finalUrl);
          if (!page) {
            throw new Error(t("site.access.parsePage"));
          }
          if (page.kind === "catalog") {
            page.items = uniqBy(page.items, (item) => item.href);
          }
          return { url: finalUrl.href, page };
        });
        // 缓存按请求地址查找，页面里的相对链接则按重定向后的地址解析。
        signal.throwIfAborted();
        remember(url, entry);
        return entry;
      },
      () => priority,
      signal,
    );
    if (!refresh) {
      return task;
    }
    return trackRefresh(groupKey, task);
  }

  async function loadComments(href: string, signal: AbortSignal, refresh: boolean) {
    const { parseCommentsResponse } = adapter;
    if (parseCommentsResponse) {
      const url = pageUrl(href);
      if (url.origin !== location.origin) {
        throw new Error(t("site.comments.invalidLink"));
      }
      return enqueue(() => read(url, signal, refresh, parseCommentsResponse));
    }
    const comments = await readGalleryComments(href, signal, refresh);
    if (comments.moreHref) {
      throw new Error(t("site.comments.loadAllError"));
    }
    return comments;
  }

  async function readGalleryComments(href: string, signal: AbortSignal, refresh: boolean) {
    const { page } = await load(href, signal, refresh);
    if (page.kind !== "gallery" || !page.comments) {
      throw new Error(t("site.comments.unavailable"));
    }
    return page.comments;
  }

  function refreshGalleryComments(href: string, signal: AbortSignal) {
    const url = adapter.galleryCommentsUrl?.(pageUrl(href));
    return url ? loadComments(url, signal, true) : readGalleryComments(href, signal, true);
  }

  async function loadGalleryCommentTotal(href: string, signal: AbortSignal): Promise<number | undefined> {
    const url = adapter.galleryCommentsUrl?.(pageUrl(href), 1);
    if (url) {
      return (await loadComments(url, signal, false)).total;
    }
  }

  async function updateGalleryFavorite(gallery: GalleryPage): Promise<GalleryFavorite> {
    const favorite = gallery.favorite;
    if (favorite && "submit" in favorite) {
      const group = adapter.pageCacheGroup(pageUrl(gallery.href)).key;
      const key = "gallery:" + group;
      const task = enqueue(async () => {
        const current = favorites.has(group) ? favorites.get(group) : favorite;
        if (!current) {
          throw new Error(t("site.favorite.session"));
        }
        if (!("submit" in current)) {
          return current;
        }
        const saved = await current.submit(!current.saved);
        const updated = { ...current, saved };
        rememberFavorite(group, updated);
        return updated;
      });
      return trackRefresh(key, task);
    }
    // EH 在原站弹窗里保存收藏；关闭后重新读取详情页确认结果。
    const { page } = await load(gallery.href, new AbortController().signal, true);
    if (page.kind !== "gallery" || !page.favorite) {
      throw new Error(t("site.favorite.refresh"));
    }
    return page.favorite;
  }

  function submitTagChange(href: string, page: TagsPage, change: TagChange): Promise<TagsPage> {
    const task = enqueue(async () => {
      const updated = await page.submit(change);
      const url = pageUrl(href);
      // 关注或隐藏标签会影响列表结果。移动标签还会让目标分组的缓存过期。
      cache.update("catalog", (entry) => (new URL(entry.url).origin === url.origin ? undefined : entry));
      cache.update("tags", (entry) => {
        if (entry.page.kind !== "tags" || new URL(entry.url).origin !== url.origin) {
          return entry;
        }
        if (entry.page.activeGroup === updated.activeGroup) {
          return { ...entry, page: updated };
        }
        if (change.kind === "move" && entry.page.activeGroup === change.target) {
          return undefined;
        }
        return entry;
      });
      cache.set(adapter.pageCacheGroup(url), url.href, { url: href, page: updated });
      return updated;
    });
    tagWrite = task;
    return task.finally(() => {
      if (tagWrite === task) {
        tagWrite = undefined;
      }
    });
  }

  return {
    cache,
    load,
    loadComments,
    refreshGalleryComments,
    loadGalleryCommentTotal,
    updateGalleryFavorite,
    submitTagChange,
  };
}
