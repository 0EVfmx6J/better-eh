import type { TagPreferences } from "../tag-picks";
import type { InitialPage, PageLoader } from "./navigation";
import type { GalleryImageLoader, ReaderImageLoader } from "./reader-image-loader";
import type { ReadingLibraryRepository } from "./reading-library";
import type { SavedSearchRepository } from "./saved-searches";
import type { SearchHistoryRepository } from "./search-history";
import type { SiteAdapter } from "./site";

/**
 * 为应用提供历史记录、阅读库以及页面和图片缓存。
 */
export interface Storage {
  /**
   * 负责搜索历史的读写与变更通知。
   */
  readonly searchHistory: SearchHistoryRepository;
  /**
   * 按站点保存和同步常用搜索。
   */
  readonly savedSearches: SavedSearchRepository;
  /**
   * 获取、合并并回写本机的选词偏好。
   *
   * @param read 读取当前设备的偏好。
   * @param apply 保存合并后的偏好。
   * @return 本次同步完成的通知。
   */
  readonly syncTagPicks?: (read: () => TagPreferences, apply: (value: TagPreferences) => void) => Promise<void>;
  /**
   * 负责浏览历史、阅读进度和稍后阅读。
   */
  readonly readingLibrary: ReadingLibraryRepository;
  /**
   * 提供可选的缓存正文图片。
   */
  readonly loadReaderImage?: ReaderImageLoader;
  /**
   * 提供可选的缓存封面和缩略图。
   */
  readonly loadGalleryImage?: GalleryImageLoader;
  /**
   * 组装当前界面的页面缓存及加载方法。
   *
   * @param adapter 当前站点的页面解析器。
   * @param initialUrl 首屏页面地址。
   * @param initialPage 已解析的首屏内容或限流状态。
   * @return 供导航使用的页面加载管道。
   */
  createPageLoader(adapter: SiteAdapter, initialUrl: string, initialPage: InitialPage): PageLoader;
}
