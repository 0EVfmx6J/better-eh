/**
 * 服务器数据备份和进度。
 */
export type { BackupInput, BackupProgress, ServerBackup } from "./types/backup";
/**
 * 公开整本缓存的资源类型与范围计算。
 */
export { bookResources, bookTargets, thumbnailBatch } from "./book-targets";
/**
 * 公开整本缓存的进度及读写接口。
 */
export type {
  BookCache,
  BookCounts,
  BookInventory,
  BookPageIndex,
  BookProgress,
  BookScope,
  ServerBookProgress,
} from "./types/book-cache";
/**
 * 提供评论正文和链接的提取方法。
 */
export { commentBody, linkifyComment } from "./comment-text";
/**
 * 提供站内导航标记和缓存分组规则。
 */
export { catalogCacheGroup, nativePageFlag, SiteAccessError } from "./navigation";
/**
 * 提供站点解析器共用的文档和地址读取方法。
 */
export { readImageUrl, readLocalLink, readText, resolveHttpUrl } from "./site-dom";
/**
 * 提供搜索分词和输入补全的范围计算。
 */
export { searchCompletionRanges, searchTokens } from "./search-query";
/**
 * 提供标签词条查找与补全方法。
 */
export { completeTagEntries, createTagIndex, tagSearchEntry } from "./tag-completion";
/**
 * 提供按需加载标签词库的方法。
 */
export { createTagDirectoryLoader, processTagRows } from "./tag-directory";
/**
 * 公开列表页及其分类筛选项。
 */
export type { CatalogJump, CatalogPage, Category } from "./types/catalog";
/**
 * 公开画廊列表、详情、评论、收藏和缩略图所用的类型。
 */
export type {
  GalleryComment,
  GalleryCommentPart,
  GalleryComments,
  GalleryFavorite,
  GalleryPage,
  GallerySummary,
  GalleryTag,
  Thumbnail,
} from "./types/gallery";
/**
 * 公开页面加载结果及其缓存接口。
 */
export type { InitialPage, PageCache, PageEntry, PageLoader, RateLimit, RateLimitedPage } from "./types/navigation";
/**
 * 公开同步页面缓存及其数据格式。
 */
export type { CachedPage, SharedPageCache } from "./types/page-cache";
/**
 * 公开阅读页及其正文图片。
 */
export type { ReaderFrame, ReaderPage } from "./types/reader";
/**
 * 公开本地阅读库数据和持久化接口。
 */
export type * from "./types/reading-library";
/**
 * 公开搜索输入中可替换的文本范围。
 */
export type { SearchCompletionRange } from "./types/search-query";
/**
 * 公开搜索历史的持久化接口。
 */
export type { SearchHistoryEntry, SearchHistoryRepository } from "./types/search-history";
/**
 * 公开常用搜索组合和存储接口。
 */
export type { SavedSearch, SavedSearchRepository } from "./types/saved-searches";
/**
 * 公开应用使用的存储接口。
 */
export type { Storage } from "./types/storage";
/**
 * 公开设备的同步开关。
 */
export type { SyncFeatures } from "./types/sync-features";
/**
 * 公开正文、封面和缩略图读取接口。
 */
export type { GalleryImageLoader, OriginImageLoader, ReaderImageLoader } from "./types/reader-image-loader";
/**
 * 公开同步记录的来源设备类型。
 */
export type { SyncDevice } from "./types/sync-device";
/**
 * 公开同步客户端与服务端共用的协议类型。
 */
export type * from "./types/sync";
/**
 * 公开解密后的同步响应格式。
 */
export type * from "./types/sync-crypto";
/**
 * 公开站点适配器、通用页面和站内导航所用的类型。
 */
export type {
  PageCacheGroup,
  PageLinks,
  SearchFilters,
  SiteAdapter,
  SiteDocument,
  SiteNavigationItem,
  SitePage,
} from "./types/site";
/**
 * 公开标签补全所用的上下文、候选项和词库接口。
 */
export type { CompleteTags, TagCompletion, TagCompletionContext, TagDirectory } from "./types/tag-completion";
/**
 * 公开原站标签管理所用的页面、偏好和编辑操作。
 */
export type { ManagedTag, TagChange, TagPreferences, TagsPage } from "./types/tags";
