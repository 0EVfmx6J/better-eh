import type { CatalogJump, CatalogPage } from "./catalog";
import type { GalleryComments, GalleryPage, GalleryTag } from "./gallery";
import type { ReaderPage } from "./reader";
import type { CompleteTags, TagDirectory } from "./tag-completion";
import type { TagsPage } from "./tags";

/**
 * 站点解析器接受当前文档，也接受从请求响应解析出的片段。
 */
export type SiteDocument = Document | DocumentFragment;

/**
 * 搜索面板与支持高级查询的站点共享的筛选项。
 */
export interface SearchFilters {
  /**
   * 最低评分。
   */
  rating?: string;
  /**
   * 页数下限。
   */
  min?: string;
  /**
   * 页数上限。
   */
  max?: string;
  /**
   * 定位到日期。
   */
  date?: string;
  /**
   * 仅看有种子的画廊。
   */
  torrent?: boolean;
  /**
   * 搜索标题。
   */
  title?: boolean;
  /**
   * 搜索标签。
   */
  tags?: boolean;
  /**
   * 搜索描述。
   */
  description?: boolean;
  /**
   * 忽略语言过滤。
   */
  language?: boolean;
  /**
   * 忽略上传者过滤。
   */
  uploader?: boolean;
  /**
   * 忽略标签过滤。
   */
  excluded?: boolean;
}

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
   * 解析原站给出的 IP 临时封禁剩余时长。
   *
   * @param text 限流提示正文。
   * @return 剩余秒数，无法确认时返回空值。
   */
  ipBanSeconds?: (text: string) => number | undefined;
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
   * @param filters 显式选择的筛选项。
   * @return 可以打开的搜索结果页地址。
   */
  search: (url: URL, query: string, filters?: SearchFilters) => string;
  /**
   * 按原站的页码规则生成搜索结果地址。
   *
   * @param href 当前的搜索地址，含排序条件。
   * @param page 已校验的目标页码。
   * @return 对应页的站内地址。
   */
  catalogPageUrl?: (href: string, page: number) => string;
  /**
   * 根据原站的时间定位规则校验跳转输入。
   *
   * @param jump 当前批次的跳转范围和起点。
   * @param value 用户输入的日期或时间间隔。
   * @param direction 相对游标的翻页方向。
   * @return 跳转地址，输入或方向无效时返回空值。
   */
  catalogTimeUrl?: (jump: CatalogJump, value: string, direction: keyof PageLinks) => string | undefined;
  /**
   * 站点支持的高级筛选，显式参数优先。
   *
   * @param url 站点列表地址。
   * @return 显式指定的筛选项。
   */
  searchFilters?: (url: URL) => SearchFilters | undefined;
  /**
   * 支持用波浪线连接可选标签。
   */
  optionalTags?: boolean;
  /**
   * 根据详情页记录的上传者名称生成快捷搜索入口。
   *
   * @param url 当前画廊的详情地址。
   * @param uploader 上传者在站点显示的名称。
   * @return 能加入搜索框的条件和站内链接，无法表示时返回空值。
   */
  uploaderSearch?: (url: URL, uploader: string) => GalleryTag | undefined;
  /**
   * 加载站点使用的标签翻译词库。
   *
   * @return 读取成功的标签翻译词库。
   * @throws 所有词库来源都无法读取时抛出。
   */
  loadTagDirectory?: () => Promise<TagDirectory>;
  /**
   * 完整词库读取期间用于补全的常用标签。
   */
  starterTags?: TagDirectory;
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
