/**
 * 用于定位页面缓存的地址。
 */
export interface CacheAddress {
  /**
   * 原站域名。
   */
  site: string;
  /**
   * 画廊编号。
   */
  galleryId: string;
  /**
   * 正文页码，详情页省略。
   */
  page?: number;
  /**
   * 从一开始的缩略图批次。
   */
  batch: number;
  /**
   * 是否为完整评论的页面。
   */
  fullComments: boolean;
}

/**
 * 站点包提供的页面地址与图片键规则。
 */
export interface SiteCacheRules {
  /**
   * 由当前规则处理的原站域名。
   */
  hosts: readonly string[];
  /**
   * 提取画廊和页码信息。
   *
   * @param url 已确认属于当前站点的页面地址。
   * @return 支持缓存的页面信息。
   */
  parseAddress(url: URL): Omit<CacheAddress, "site"> | undefined;
  /**
   * 提取 CDN 图片的资源键。
   *
   * @param url 原站图片地址。
   * @return 可识别的 CDN 图片键。
   */
  imageKey(url: URL): string | undefined;
}

/**
 * 由客户端或服务端组装的缓存规则。
 */
export interface CacheRules {
  /**
   * 根据原站页面地址定位缓存。
   *
   * @param href 原站页面地址。
   * @return 可缓存页面的地址信息。
   */
  address(href: string): CacheAddress | undefined;
  /**
   * 从原站 URL 计算可作为文件名的图片键。
   *
   * @param href 原站图片地址。
   * @return 图片资源键或通用 URL 哈希。
   */
  imageKey(href: string): Promise<string>;
}
