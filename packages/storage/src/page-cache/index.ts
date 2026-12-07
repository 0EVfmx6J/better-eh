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
import { createLocalPageCache } from "./local";
import { createPageOrigin } from "./origin";

function pageUrl(href: string): URL {
  const url = new URL(href, location.href);
  url.hash = "";
  return url;
}

function pageSnapshot({ url, page }: PageEntry): CachedPage | undefined {
  if (page.kind === "reader") {
    return { url, page };
  }
  if (page.kind === "gallery") {
    const { favorite } = page;
    return {
      url,
      page: {
        ...page,
        favorite: favorite && { saved: favorite.saved, href: "href" in favorite ? favorite.href : undefined },
      },
    };
  }
}

function restorePage(adapter: SiteAdapter, url: URL, entry: CachedPage): PageEntry | undefined {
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
    const snapshot = entry.page.favorite;
    const link = resolveHttpUrl(snapshot?.href, finalUrl);
    const favorite =
      snapshot && link?.origin === url.origin
        ? { href: link.href, saved: snapshot.saved }
        : snapshot && adapter.restoreGalleryFavorite?.(finalUrl, snapshot.saved);
    return { url: finalUrl.href, page: { ...entry.page, favorite } };
  }
  return { url: finalUrl.href, page: entry.page };
}

/**
 * 按站点限制串行读取页面，解析响应并复用已加载的内容。
 *
 * @param adapter 当前站点使用的适配器。
 * @param initialUrl 首屏数据对应的地址。
 * @param initialPage 挂载时已解析好的首屏数据或限流状态。
 * @param sharedCache 可选的跨设备详情和阅读页缓存。
 * @return 可读取同源页面、评论、收藏状态和标签变更的加载器。
 * @throws 首屏地址无法解析为有效 URL 时抛出。
 */
export function createPageLoader(
  adapter: SiteAdapter,
  initialUrl: string,
  initialPage: InitialPage,
  sharedCache?: SharedPageCache,
): PageLoader {
  const cache = createLocalPageCache();
  const read = createPageOrigin(initialPage.kind === "rate-limited");
  const initial = pageUrl(initialUrl);
  let tail: Promise<unknown> =
    initialPage.kind === "rate-limited" ? Promise.resolve() : remember(initial, { url: initialUrl, page: initialPage });

  function enqueue<T>(run: () => Promise<T>): Promise<T> {
    const task = tail.then(run);
    // 本次请求报错仍要交给调用者，但不能因此阻塞后面的请求。
    tail = task.catch(() => undefined);
    return task;
  }

  async function remember(url: URL, entry: PageEntry): Promise<void> {
    const group = adapter.pageCacheGroup(url);
    if (sharedCache && group.kind === entry.page.kind) {
      const snapshot = pageSnapshot(entry);
      if (snapshot) {
        await sharedCache.write(url, snapshot).catch(() => undefined);
      }
    }
    cache.set(group, url.href, entry);
  }

  async function readShared(url: URL, kind: SitePage["kind"], signal: AbortSignal) {
    if (sharedCache && (kind === "gallery" || kind === "reader")) {
      const cached = await sharedCache.read(url, signal).catch(() => undefined);
      signal.throwIfAborted();
      return cached && restorePage(adapter, url, cached);
    }
  }

  function load(href: string, signal: AbortSignal, refresh = false): Promise<PageEntry> {
    const url = pageUrl(href);
    if (url.origin !== location.origin) {
      return Promise.reject(new Error("此链接需要在原站打开。"));
    }
    return enqueue(async () => {
      if (signal.aborted) {
        throw signal.reason;
      }
      const group = adapter.pageCacheGroup(url);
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
          throw new Error("无法读取此页面，可以从原站打开。");
        }
        if (page.kind === "catalog") {
          page.items = uniqBy(page.items, (item) => item.href);
        }
        return { url: finalUrl.href, page };
      });
      // 缓存按请求地址查找，页面里的相对链接则按重定向后的地址解析。
      await remember(url, entry);
      signal.throwIfAborted();
      return entry;
    });
  }

  async function loadComments(href: string, signal: AbortSignal, refresh: boolean) {
    const { parseCommentsResponse } = adapter;
    if (parseCommentsResponse) {
      const url = pageUrl(href);
      if (url.origin !== location.origin) {
        throw new Error("评论链接无效。");
      }
      return enqueue(() => read(url, signal, refresh, parseCommentsResponse));
    }
    const comments = await readGalleryComments(href, signal, refresh);
    if (comments.moreHref) {
      throw new Error("无法读取完整评论。");
    }
    return comments;
  }

  async function readGalleryComments(href: string, signal: AbortSignal, refresh: boolean) {
    const { page } = await load(href, signal, refresh);
    if (page.kind !== "gallery" || !page.comments) {
      throw new Error("无法读取评论。");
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
      return enqueue(async () => {
        const saved = await favorite.submit(!favorite.saved);
        const updated = { ...favorite, saved };
        if (sharedCache) {
          const url = pageUrl(gallery.href);
          await remember(url, { url: url.href, page: { ...gallery, favorite: updated } });
        }
        return updated;
      });
    }
    // EH 在原站弹窗里保存收藏；关闭后重新读取详情页确认结果。
    const { page } = await load(gallery.href, new AbortController().signal, true);
    if (page.kind !== "gallery" || !page.favorite) {
      throw new Error("无法确认收藏状态，请刷新页面后重试。");
    }
    return page.favorite;
  }

  function submitTagChange(href: string, page: TagsPage, change: TagChange): Promise<TagsPage> {
    return enqueue(async () => {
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
