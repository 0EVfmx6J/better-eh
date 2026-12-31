import type { OriginImageLoader, Storage, SyncFeatures } from "@better-eh/core";
import type { CacheRules } from "@better-eh/core/cache";
import { createBookCache } from "./book-cache";
import { createBookDatabase } from "./book-cache/database";
import { createReadingCache } from "./book-cache/reading";
import { createBookSync } from "./book-cache/sync";
import { createSyncClient } from "./client";
import { createImageCacheLoaders } from "./image-cache";
import { createImageSync } from "./image-cache/sync";
import { createPageLoader } from "./page-cache";
import { createSharedPageCache } from "./page-cache/sync";
import { createReadingLibrary } from "./reading-library";
import { createSavedSearches } from "./saved-searches";
import { createSearchHistory } from "./search-history";
import { createTagSync } from "./tag-picks";

const disabled = {
  searchHistory: false,
  tagPicks: false,
  savedSearches: false,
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
    tagPicks: features.tagPicks,
    savedSearches: features.savedSearches,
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
  const books = images && createBookDatabase(images.rules);
  const loaders =
    images &&
    books &&
    createImageCacheLoaders(images.loadOrigin, browser.location.hostname, images.rules, books, imageSync);
  const sync =
    connection && (pageSync || imageSync) && images && books && loaders
      ? createBookSync(connection, books, loaders, images.rules)
      : undefined;
  const reading = images && books && loaders && createReadingCache(books, loaders, images.rules, sync);
  const storage: Storage = {
    searchHistory: createSearchHistory(browser, features.searchHistory ? client : undefined),
    syncTagPicks:
      features.tagPicks && client && connection
        ? createTagSync(client, browser, connection.endpoint, connection.pairingCode)
        : undefined,
    savedSearches: createSavedSearches(browser, features.savedSearches ? client : undefined, connection),
    readingLibrary: createReadingLibrary(browser, scope, client),
    loadGalleryImage: reading?.loadGalleryImage,
    loadReaderImage: reading?.loadReaderImage,
    createPageLoader(adapter, initialUrl, initialPage) {
      const loader = createPageLoader(adapter, initialUrl, initialPage, books, pageSync);
      if (books && loaders && images && reading) {
        if (initialPage.kind !== "rate-limited") {
          reading.observe({ url: initialUrl, page: initialPage }, adapter);
        }
        return {
          ...loader,
          bookCache: createBookCache(
            books,
            loader,
            loaders,
            images.rules,
            reading,
            adapter.galleryThumbnailPageUrl,
            sync,
            pageSync?.settle,
          ),
          async load(href, signal, refresh, priority) {
            const entry = await loader.load(href, signal, refresh, priority);
            reading.observe(entry, adapter, refresh);
            return entry;
          },
        };
      }
      return loader;
    },
  };
  return { ...storage, checkConnection: () => client?.checkConnection() };
}
