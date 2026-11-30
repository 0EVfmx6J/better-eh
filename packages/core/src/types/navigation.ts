import type { PageCacheGroup, SitePage } from "./site";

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
