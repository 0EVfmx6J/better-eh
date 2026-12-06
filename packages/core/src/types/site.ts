import type { CatalogPage } from "./catalog";
import type { GalleryComments, GalleryFavorite, GalleryPage } from "./gallery";
import type { ReaderPage } from "./reader";
import type { CompleteTags, TagDirectory } from "./tag-completion";
import type { TagsPage } from "./tags";

/**
 * 站点解析器接受当前文档，也接受从请求响应解析出的片段。
 */
export type SiteDocument = Document | DocumentFragment;

/**
 * 同类内容可继续加载的两个方向。
 */
export interface PageLinks {
  /**
   * 加载前一页使用的地址。
   */
  previous?: string;
  /**
   * 加载后一页使用的地址。
   */
  next?: string;
}

/**
 * 站点适配器能够解析的页面类型。
 */
export type SitePage = CatalogPage | GalleryPage | ReaderPage | TagsPage;

/**
 * 可一起保留或淘汰的一组页面缓存。
 */
export interface PageCacheGroup {
  /**
   * 区分页面类型或要执行的操作。
   */
  kind: SitePage["kind"];
  /**
   * 用于查词或标记这条记录的稳定键。
   */
  key: string;
}

/**
 * 显示在站点导航里的一个入口。
 */
export interface SiteNavigationItem {
  /**
   * 站点或当前导航提供的稳定标识，用来匹配同一条记录。
   */
  id: string;
  /**
   * 显示给用户的文字。
   */
  label: string;
  /**
   * 指向这条记录对应的站内地址。
   */
  href: string;
  /**
   * 这个入口是否应直接打开原站界面。
   */
  native?: boolean;
}

/**
 * 把站点网址、DOM 和接口差异转换成界面共用的模型。
 */
export interface SiteAdapter {
  /**
   * 站点标签全名或适配器名称。
   */
  readonly name: string;
  /**
   * 解析该域名下的首页地址。
   *
   * @param url 当前站点的任意地址。
   * @return 该域名的首页地址。
   */
  readonly home: (url: URL) => string;
  /**
   * 判断哪些地址属于同一组可复用的缓存。
   *
   * @param url 将要归类的页面地址。
   * @return 对应的页面类型与缓存分组键。
   */
  pageCacheGroup: (url: URL) => PageCacheGroup;
  /**
   * 将同一画廊的不同入口整理成同一个地址。
   *
   * @param url 原站画廊地址。
   * @return 可以跨分页识别同一画廊的规范地址。
   */
  canonicalGalleryUrl?: (url: URL) => string;
  /**
   * 由详情地址和页码推导阅读页地址。
   *
   * @param gallery 画廊详情页地址。
   * @param index 从 1 开始的目标页码。
   * @return 能推导的阅读页地址，否则返回空值。
   */
  readerPageUrl?: (gallery: URL, index: number) => string | undefined;
  /**
   * 生成指定缩略图批次的详情页地址。
   *
   * @param gallery 画廊详情页地址。
   * @param batch 从零开始的缩略图批次。
   * @return 对应批次的画廊详情页地址。
   */
  galleryThumbnailPageUrl?: (gallery: URL, batch: number) => string;
  /**
   * 生成站点的画廊评论接口地址。
   *
   * @param gallery 要查询评论的画廊地址。
   * @param perPage 单次要拿到的最大条数。
   * @return 独立评论接口的地址，不支持时返回空值。
   */
  galleryCommentsUrl?: (gallery: URL, perPage?: number) => string | undefined;
  /**
   * 为从同步缓存打开的画廊恢复直接提交收藏的入口。
   *
   * @param gallery 当前详情页地址。
   * @param saved 缓存的原站收藏状态。
   * @return 当前站点支持的收藏操作。
   */
  restoreGalleryFavorite?: (gallery: URL, saved: boolean) => GalleryFavorite | undefined;
  /**
   * 列出当前站点可以访问的导航入口。
   *
   * @param url 当前站点地址。
   * @return 该站点可以显示的导航入口。
   */
  navigation?: (url: URL) => SiteNavigationItem[];
  /**
   * 根据输入生成站点的搜索结果地址。
   *
   * @param url 当前站点页面地址。
   * @param query 用户提交的查询。
   * @return 可以打开的搜索结果页地址。
   */
  search: (url: URL, query: string) => string;
  /**
   * 加载站点使用的标签翻译词库。
   *
   * @return 读取成功的标签翻译词库。
   * @throws 所有词库来源都无法读取时抛出。
   */
  loadTagDirectory?: () => Promise<TagDirectory>;
  /**
   * 异步补全标签，信号取消后可停止查询。
   */
  completeTags?: CompleteTags;
  /**
   * 解析站点独立评论接口的响应正文。
   *
   * @param body 评论接口的响应正文。
   * @param url 这次评论请求的最终地址。
   * @return 站点返回的评论和分页信息。
   * @throws 评论接口返回无法解析或不符合预期的数据时抛出。
   */
  parseCommentsResponse?: (body: string, url: URL) => GalleryComments;
  /**
   * 识别并解析当前文档，遇到未知页面时返回空值。
   *
   * @param document 当前原站文档或从同源响应提取的片段。
   * @param url 要解析的页面地址。
   * @return 解析后的站点页面，无法识别时返回空值。
   */
  parse: (document: SiteDocument, url: URL) => SitePage | undefined;
}
