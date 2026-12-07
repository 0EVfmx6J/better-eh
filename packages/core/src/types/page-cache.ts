import type { GalleryPage } from "./gallery";
import type { ReaderPage } from "./reader";

/**
 * 存在同步服务上的画廊详情或阅读页快照。
 */
export interface CachedPage {
  /**
   * 页面重定向后的最终地址。
   */
  url: string;
  /**
   * 可序列化的页面内容。
   */
  page:
    | ReaderPage
    | (Omit<GalleryPage, "favorite"> & {
        /**
         * 由原站确认的收藏状态和可选的收藏窗口地址。
         */
        favorite?: {
          /**
           * 画廊是否已被收藏。
           */
          saved: boolean;
          /**
           * 管理原站收藏的窗口地址。
           */
          href?: string;
        };
      });
}

/**
 * 供站内导航复用的跨设备页面缓存。
 */
export interface SharedPageCache {
  /**
   * 查询指定地址的详情或阅读页。
   *
   * @param url 站内页面的请求地址。
   * @param signal 导航的取消信号。
   * @return 缓存的页面，未命中时返回空值。
   */
  read(url: URL, signal: AbortSignal): Promise<CachedPage | undefined>;
  /**
   * 保存或更新指定地址对应的页面数据。
   *
   * @param url 站内页面的请求地址。
   * @param entry 已成功解析的页面。
   * @return 无返回值，缓存写入由实现后台调度。
   */
  write(url: URL, entry: CachedPage): void;
}
