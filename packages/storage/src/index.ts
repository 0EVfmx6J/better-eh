import type { OriginImageLoader, Storage, SyncFeatures } from "@better-eh/core";
import type { CacheRules } from "@better-eh/core/cache";
import { createSyncClient } from "./client";
import { createImageCacheLoaders } from "./image-cache";
import { createImageSync } from "./image-cache/sync";
import { createPageLoader } from "./page-cache";
import { createSharedPageCache } from "./page-cache/sync";
import { createReadingLibrary } from "./reading-library";
import { createSearchHistory } from "./search-history";

const disabled = {
  searchHistory: false,
  readingHistory: false,
  readingProgress: false,
  readLater: false,
  imageCache: false,
  pageCache: false,
};

interface SyncConnection {
  /**
   * 同步服务的完整接口地址。
   */
  endpoint: string;
  /**
   * 当前服务的配对码。
   */
  pairingCode: string;
  /**
   * 当前站点域名。
   */
  site: string;
  /**
   * 这台设备打开的同步能力。
   */
  features: SyncFeatures;
}

interface ImageSources {
  /**
   * 浏览器提供的原站图片下载方式。
   */
  loadOrigin: OriginImageLoader;
  /**
   * 用来定位图片与页面缓存的规则。
   */
  rules: CacheRules;
}

/**
 * 组装供界面使用的存储能力。
 *
 * @param browser 当前浏览器窗口。
 * @param connection 已启用的同步连接和能力开关。
 * @param images 原站图片下载方式和用于定位缓存的规则。
 * @return 界面使用的存储及同步连接检查方法。
 */
export function createStorage(browser: Window, connection?: SyncConnection, images?: ImageSources) {
  const features = connection?.features ?? disabled;
  const scope = {
    searchHistory: features.searchHistory,
    readingHistory: features.readingHistory,
    readingProgress: features.readingProgress,
    readLater: features.readLater,
  };
  const client =
    connection && createSyncClient(connection.endpoint, connection.pairingCode, connection.site, scope, browser);
  const pageSync =
    connection && features.pageCache && images
      ? createSharedPageCache(connection.endpoint, connection.pairingCode, images.rules)
      : undefined;
  const imageSync =
    connection && features.imageCache && images
      ? createImageSync(connection.endpoint, connection.pairingCode, images.rules.imageKey)
      : undefined;
  const storage: Storage = {
    searchHistory: createSearchHistory(browser, features.searchHistory ? client : undefined),
    readingLibrary: createReadingLibrary(browser, scope, client),
    ...(images && createImageCacheLoaders(images.loadOrigin, browser.location.hostname, images.rules, imageSync)),
    createPageLoader(adapter, initialUrl, initialPage) {
      return createPageLoader(adapter, initialUrl, initialPage, pageSync);
    },
  };
  return { ...storage, checkConnection: () => client?.checkConnection() };
}
