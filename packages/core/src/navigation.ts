import { delay, uniqBy } from "es-toolkit";
import { resolveHttpUrl } from "./site-dom";
import type { GalleryFavorite, GalleryPage } from "./types/gallery";
import type { PageCache, PageEntry } from "./types/navigation";
import type { CachedPage, SharedPageCache } from "./types/page-cache";
import type { PageCacheGroup, SiteAdapter, SitePage } from "./types/site";
import type { TagChange, TagsPage } from "./types/tags";

/**
 * 记录是否显示原站的地址参数和浏览器历史标记。
 */
export const nativePageFlag = "better-eh-native";

/**
 * 去掉分页参数，让同一组筛选结果的各页共用缓存分组。
 *
 * @param url 站点解析、导航或命令对应的页面地址。
 * @param paginationParams 从分组键中排除的分页参数名称。
 * @return 当前查询内容共用的列表缓存分组。
 */
export function catalogCacheGroup(url: URL, paginationParams: readonly string[]): PageCacheGroup {
  const group = new URL(url);
  group.pathname = group.pathname.replace(/\/$/, "");
  group.hash = "";
  for (const parameter of paginationParams) {
    group.searchParams.delete(parameter);
  }
  group.searchParams.sort();
  return { kind: "catalog", key: group.href };
}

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
 * @param initialPage 挂载时已解析好的首屏数据。
 * @param cache 页面加载器用来复用已解析内容的缓存实现。
 * @param sharedCache 可选的跨设备详情和阅读页缓存。
 * @return 可读取同源页面、评论、收藏状态和标签变更的加载器。
 * @throws 首屏地址无法解析为有效 URL 时抛出。
 */
export function createPageLoader(
  adapter: SiteAdapter,
  initialUrl: string,
  initialPage: SitePage,
  cache: PageCache,
  sharedCache?: SharedPageCache,
) {
  const initial = pageUrl(initialUrl);
  remember(initial, { url: initialUrl, page: initialPage });
  // 首屏已经向原站发过请求，自动预加载也要等满一次请求间隔。
  let availableAt = Date.now() + 900;
  let blockedUntil = 0;
  let tail: Promise<unknown> = Promise.resolve();

  function enqueue<T>(run: () => Promise<T>): Promise<T> {
    const task = tail.then(run);
    // 本次请求报错仍要交给调用者，但不能因此阻塞后面的请求。
    tail = task.catch(() => undefined);
    return task;
  }

  function remember(url: URL, entry: PageEntry): void {
    const group = adapter.pageCacheGroup(url);
    cache.set(group, url.href, entry);
    if (sharedCache && group.kind === entry.page.kind) {
      const snapshot = pageSnapshot(entry);
      if (snapshot) {
        void sharedCache.write(url, snapshot).catch(() => undefined);
      }
    }
  }

  async function readShared(url: URL, kind: SitePage["kind"], signal: AbortSignal) {
    if (sharedCache && (kind === "gallery" || kind === "reader")) {
      const cached = await sharedCache.read(url, signal).catch(() => undefined);
      signal.throwIfAborted();
      return cached && restorePage(adapter, url, cached);
    }
  }

  async function read<T>(
    url: URL,
    signal: AbortSignal,
    refresh: boolean,
    parse: (body: string, finalUrl: URL) => T,
  ): Promise<T> {
    if (signal.aborted) {
      throw signal.reason;
    }
    if (blockedUntil > Date.now()) {
      throw new Error("站点触发了访问限流，请稍后重试。");
    }
    const wait = availableAt - Date.now();
    if (wait > 0) {
      await delay(wait);
    }
    if (signal.aborted) {
      throw signal.reason;
    }

    try {
      const response = await fetch(url, { credentials: "same-origin", signal, cache: refresh ? "reload" : "default" });
      const body = await response.text();
      // 有些限流响应只在正文里说明原因，不能只看 HTTP 状态。
      if (
        response.status === 429 ||
        /(?:temporarily banned|excessive pageloads|too many requests)/i.test(body.slice(0, 1600))
      ) {
        const retryAfter = response.headers.get("Retry-After");
        const milliseconds =
          retryAfter && /^\d+$/.test(retryAfter)
            ? Number(retryAfter) * 1000
            : Date.parse(retryAfter ?? "") - Date.now();
        blockedUntil = Date.now() + (milliseconds > 0 ? milliseconds : 60_000);
        throw new Error("站点触发了访问限流，请稍后重试。");
      }
      if (!response.ok) {
        throw new Error("站点返回 HTTP " + response.status + "。");
      }
      const finalUrl = new URL(response.url || url.href);
      if (finalUrl.origin !== url.origin || (response.redirected && /^\/login\/?$/.test(finalUrl.pathname))) {
        throw new Error("请在原站完成登录后重试。");
      }
      return parse(body, finalUrl);
    } finally {
      availableAt = Math.max(availableAt, Date.now() + 900);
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
      return read(url, signal, refresh, (html, finalUrl) => {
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
        const entry = { url: finalUrl.href, page };
        // 缓存按请求地址查找，页面里的相对链接则按重定向后的地址解析。
        remember(url, entry);
        return entry;
      });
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
      const saved = await enqueue(() => favorite.submit(!favorite.saved));
      const updated = { ...favorite, saved };
      if (sharedCache) {
        const url = pageUrl(gallery.href);
        remember(url, { url: url.href, page: { ...gallery, favorite: updated } });
      }
      return updated;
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
    load,
    loadComments,
    refreshGalleryComments,
    loadGalleryCommentTotal,
    updateGalleryFavorite,
    submitTagChange,
  };
}
