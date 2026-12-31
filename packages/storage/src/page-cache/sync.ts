import type { SharedPageCache } from "@better-eh/core";
import { pageCacheNames, type CacheRules } from "@better-eh/core/cache";
import { decodeCachedPage, maxCachedPageBytes, pageCacheContentType } from "@better-eh/core/page-cache";
import { createCacheTransport } from "../cache-transport";
import { createCacheWrites } from "../cache-writes";

/**
 * 创建与其他配对设备共享的站内页面缓存。
 *
 * @param endpoint 同步接口地址。
 * @param pairingCode 部署者分发给设备的配对码。
 * @param rules 与同步服务共用的资源地址规则。
 * @return 读取及更新详情和阅读页快照的方法。
 */
export function createSharedPageCache(endpoint: string, pairingCode: string, rules: CacheRules) {
  const exchange = createCacheTransport(new URL("page-cache", endpoint), pairingCode, pageCacheContentType);
  const queue = createCacheWrites();
  const cache: SharedPageCache = {
    async read(url, signal) {
      const reply = await exchange({ action: "get", pageHref: url.href }, 2000, signal);
      return reply?.bytes && decodeCachedPage(reply.bytes);
    },
    write(url, entry) {
      const address = rules.address(url.href);
      if (address) {
        const bytes = new TextEncoder().encode(JSON.stringify(entry));
        if (bytes.length <= maxCachedPageBytes) {
          queue.enqueue(pageCacheNames(address).name, bytes.length, async () => {
            await exchange({ action: "put", pageHref: url.href }, 5000, undefined, bytes);
          });
        }
      }
    },
  };
  return { ...cache, settle: queue.settle };
}
