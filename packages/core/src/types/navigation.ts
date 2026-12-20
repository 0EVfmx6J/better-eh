import type { BookCache } from "./book-cache";
import type { GalleryComments, GalleryFavorite, GalleryPage } from "./gallery";
import type { PageCacheGroup, SitePage } from "./site";
import type { TagChange, TagsPage } from "./tags";

/**
 * 首屏可从原站解析，也可以在原站限流时只挂载增强界面。
 */
export type InitialPage = SitePage | RateLimitedPage;

/**
 * 原站明确返回的限制信息。重试时间使用设备本地的毫秒时间戳。
 */
export interface RateLimit {
  /**
   * 原站明确指出 IP 被临时封禁。
   */
  ipBanned: boolean;
  /**
   * 原站没有给出等待时间时留空。
   */
  retryAt?: number;
}

/**
 * 原站限流时，在增强界面中保留阅读入口。
 */
export interface RateLimitedPage {
  /**
   * 表示原站返回了限流响应。
   */
  kind: "rate-limited";
  /**
   * 以首屏响应时间为基准，返回历史快照时仍沿用同一截止时间。
   */
  limit: RateLimit;
  /**
   * 用于显示限流状态的标题。
   */
  title: string;
}

/**
 * 一次页面加载的结果，包含最终地址和解析后的内容。
 */
export interface PageEntry {
  /**
   * 用于读取或恢复该记录的页面地址。
   */
  url: string;
  /**
   * 解析后的页面数据。
   */
  page: SitePage;
}

/**
 * 页面加载器使用的缓存接口。
 */
export interface PageCache {
  /**
   * 读取指定分组和地址对应的缓存条目。
   *
   * @param group 页面所属的缓存分组。
   * @param href 要查询的页面地址。
   * @return 找到的缓存条目，否则返回空值。
   */
  get(group: PageCacheGroup, href: string): PageEntry | undefined;
  /**
   * 在指定分组保存解析后的页面。
   *
   * @param group 要写入的缓存分组。
   * @param href 作为键保存的请求地址。
   * @param entry 最终页面地址及其解析结果。
   * @return 不返回值。
   */
  set(group: PageCacheGroup, href: string, entry: PageEntry): void;
  /**
   * 批量替换缓存条目，返回空值时移除对应条目。
   *
   * @param kind 要遍历的页面类型。
   * @param update 根据原条目返回新条目，返回空值表示淘汰。
   * @return 不返回值。
   */
  update(kind: SitePage["kind"], update: (entry: PageEntry) => PageEntry | undefined): void;
}

/**
 * 页面缓存管道和同源页面操作。
 */
export interface PageLoader {
  /**
   * 与站内导航共用页面加载队列的整本缓存。
   */
  bookCache?: BookCache;
  /**
   * 当前界面的页面缓存。
   */
  cache: PageCache;
  /**
   * 加载站内页面。
   *
   * @param href 页面地址。
   * @param signal 导航的取消信号。
   * @param refresh 是否直接请求原站。
   * @param priority 当前页、交互、相邻页、预览及后台下载的顺序。
   * @return 加载后的页面。
   */
  load(href: string, signal: AbortSignal, refresh?: boolean, priority?: 0 | 1 | 2 | 3 | 4): Promise<PageEntry>;
  /**
   * 获取指定地址的评论。
   *
   * @param href 评论地址。
   * @param signal 读取的取消信号。
   * @param refresh 是否强制刷新。
   * @return 评论内容及分页信息。
   */
  loadComments(href: string, signal: AbortSignal, refresh: boolean): Promise<GalleryComments>;
  /**
   * 重新加载画廊评论。
   *
   * @param href 画廊地址。
   * @param signal 读取的取消信号。
   * @return 最新评论。
   */
  refreshGalleryComments(href: string, signal: AbortSignal): Promise<GalleryComments>;
  /**
   * 查询画廊的评论总数。
   *
   * @param href 画廊地址。
   * @param signal 读取的取消信号。
   * @return 评论总数。
   */
  loadGalleryCommentTotal(href: string, signal: AbortSignal): Promise<number | undefined>;
  /**
   * 确认画廊的原站收藏状态。
   *
   * @param gallery 要操作的画廊。
   * @return 原站确认的收藏状态。
   */
  updateGalleryFavorite(gallery: GalleryPage): Promise<GalleryFavorite>;
  /**
   * 保存原站标签设置。
   *
   * @param href 标签管理地址。
   * @param page 当前标签管理页。
   * @param change 用户提交的变更。
   * @return 原站更新后的标签管理页。
   */
  submitTagChange(href: string, page: TagsPage, change: TagChange): Promise<TagsPage>;
}
