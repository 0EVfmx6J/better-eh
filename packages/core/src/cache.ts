import type { CacheRules, SiteCacheRules } from "./types/cache.ts";

/**
 * 公开站点包和缓存调用方使用的接口。
 */
export type { CacheRules, SiteCacheRules } from "./types/cache.ts";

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
