import type { CacheAddress, CacheRules, SiteCacheRules } from "./types/cache.ts";

/**
 * 公开站点包和缓存调用方使用的接口。
 */
export type { CacheRules, SiteCacheRules } from "./types/cache.ts";

/**
 * 返回读写同一远端页面快照时共用的资源路径。
 *
 * @param address 已解析的站点、画廊和分页信息。
 * @return 页面快照及可选的首批缩略图清单路径。
 */
export function pageCacheNames(address: CacheAddress): {
  // 页面快照的相对路径。
  name: string;
  // 首批缩略图清单的相对路径。
  thumbnails?: string;
} {
  const gallery = address.site + "/gallery/" + address.galleryId;
  if (address.page) {
    return { name: gallery + "/reader/" + address.page + "/page.json" };
  }
  const batch = gallery + "/thumbnails/" + address.batch;
  if (address.fullComments) {
    return { name: address.batch === 1 ? gallery + "/gallery-hc1.json" : batch + "/page-hc1.json" };
  }
  return address.batch === 1
    ? { name: gallery + "/gallery.json", thumbnails: batch + "/page.json" }
    : { name: batch + "/page.json" };
}

/**
 * 从已注册的站点规则生成页面缓存地址与图片键。
 *
 * @param sites 客户端或服务端注册的站点规则。
 * @return 页面地址解析和图片键计算方法。
 */
export function createCacheRules(sites: readonly SiteCacheRules[]): CacheRules {
  return {
    address(href) {
      try {
        const url = new URL(href);
        const site = url.hostname;
        if (url.origin !== "https://" + site || url.username || url.password) {
          return undefined;
        }
        const address = sites.find((rules) => rules.hosts.includes(site))?.parseAddress(url);
        return address && { ...address, site };
      } catch {
        return undefined;
      }
    },
    async imageKey(href) {
      const url = new URL(href);
      url.hash = "";
      if (!url.search) {
        for (const rules of sites) {
          const key = rules.imageKey(url);
          if (key) {
            return key;
          }
        }
      }
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(url.href));
      return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    },
  };
}
