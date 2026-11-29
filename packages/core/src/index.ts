/**
 * 提供评论正文和链接的提取方法。
 */
export { commentBody, linkifyComment } from "./comment-text";
/**
 * 提供站内页面加载和缓存所用的接口。
 */
export { catalogCacheGroup, createPageLoader, nativePageFlag } from "./navigation";
/**
 * 提供站内页面加载和缓存所用的接口。
 */
export type { PageCache, PageEntry } from "./navigation";
/**
 * 提供站点解析器共用的文档和地址读取方法。
 */
export { readImageUrl, readLocalLink, readText, resolveHttpUrl, type SiteDocument } from "./site-dom";
/**
 * 提供搜索分词和输入补全的范围计算。
 */
export { searchCompletionRanges, searchTokens, type SearchCompletionRange } from "./search-query";
/**
 * 提供标签词条查找与补全方法。
 */
export { completeTagEntries, tagSearchEntry, type TagCompletionContext } from "./tag-completion";
/**
 * 提供按需加载标签词库的方法。
 */
export { createTagDirectoryLoader } from "./tag-directory";
/**
 * 公开各站点适配器与界面共用的页面模型。
 */
export type * from "./types";
/**
 * 公开本地阅读库数据和持久化接口。
 */
export type * from "./reading-library";
