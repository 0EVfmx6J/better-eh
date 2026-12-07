import type { SharedPageCache } from "@better-eh/core";
import { decodeCachedPage, maxCachedPageBytes, pageCacheContentType } from "@better-eh/core/page-cache";
import { cacheKey, createCacheTransport } from "../cache-transport";

function pageKey(url: URL): Promise<string> {
  const key = new URL(url);
  key.hash = "";
  key.pathname = key.pathname.replace(/\/$/, "");
  key.searchParams.sort();
  return cacheKey("page v1 " + key.href);
}

/**
 * 创建与其他配对设备共享的站内页面缓存。
 *
 * @param endpoint 同步接口地址。
 * @param pairingCode 部署者分发给设备的配对码。
 * @return 读取及更新详情和阅读页快照的方法。
 */
export function createSharedPageCache(endpoint: string, pairingCode: string): SharedPageCache {
  const exchange = createCacheTransport(new URL("page-cache", endpoint), pairingCode, pageCacheContentType);
  return {
    async read(url, signal) {
      const reply = await exchange({ action: "get", key: await pageKey(url) }, 2000, signal);
      return reply?.bytes && decodeCachedPage(reply.bytes);
    },
    async write(url, entry) {
      const bytes = new TextEncoder().encode(JSON.stringify(entry));
      if (bytes.length <= maxCachedPageBytes) {
        await exchange({ action: "put", key: await pageKey(url) }, 5000, undefined, bytes);
      }
    },
  };
}
