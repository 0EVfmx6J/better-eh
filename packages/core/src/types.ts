import type { SiteDocument } from "./site-dom";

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
 * 画廊列表上的分类筛选项。
 */
export interface Category {
  /**
   * 显示给用户的文字。
   */
  label: string;
  /**
   * 指向这条记录对应的站内地址。
   */
  href: string;
  /**
   * 当前筛选是否选中了这个分类。
   */
  selected: boolean;
}

/**
 * 列表、收藏夹和详情页共用的画廊概览。
 */
export interface GallerySummary {
  /**
   * 指向这条记录对应的站内地址。
   */
  href: string;
  /**
   * 界面显示的标题。
   */
  title: string;
  /**
   * 画廊封面的图片地址。
   */
  cover?: string;
  /**
   * 原站给画廊标注的分类名。
   */
  category: string;
  /**
   * 画廊的总页数，未知时为零。
   */
  pages: number;
  /**
   * 站点显示的发布时间。
   */
  posted: string;
}

/**
 * 一张阅读页缩略图，可使用独立图片或雪碧图。
 */
export interface Thumbnail {
  /**
   * 指向这条记录对应的站内地址。
   */
  href: string;
  /**
   * 从 1 开始的正文页码。
   */
  index: number;
  /**
   * 图片资源地址。
   */
  image?: string;
  /**
   * 缩略图在雪碧图中的裁切位置和尺寸。
   */
  sprite?: {
    /**
     * 缩略图在雪碧图上的水平裁切起点。
     */
    x: number;
    /**
     * 缩略图在雪碧图上的垂直裁切起点。
     */
    y: number;
    /**
     * 宽度，单位为像素。
     */
    width: number;
    /**
     * 高度，单位为像素。
     */
    height: number;
  };
}

/**
 * 站点中可浏览或搜索画廊的列表页。
 */
export interface CatalogPage extends PageLinks {
  /**
   * 区分页面类型或要执行的操作。
   */
  kind: "catalog";
  /**
   * 界面显示的标题。
   */
  title: string;
  /**
   * 当前搜索条件的原始文本。
   */
  query: string;
  /**
   * 该列表无结果时单独使用的提示。
   */
  emptyMessage?: string;
  /**
   * 当前页面可用的分类筛选项。
   */
  categories: Category[];
  /**
   * 是否忽略站点默认过滤以及用于切换状态的地址。
   */
  defaultFilters?: {
    /**
     * 切换是否忽略默认过滤时要加载的地址。
     */
    href: string;
    /**
     * 当前查询是否忽略了站点的默认过滤。
     */
    disabled: boolean;
  };
  /**
   * 当前站点单独展示的推荐或热门画廊列表。
   */
  featured?: {
    /**
     * 界面显示的标题。
     */
    title: string;
    /**
     * 当前响应中已经解析出的条目。
     */
    items: GallerySummary[];
  };
  /**
   * 主列表单独显示的标题。
   */
  itemsTitle?: string;
  /**
   * 当前响应中已经解析出的条目。
   */
  items: GallerySummary[];
}

/**
 * 画廊上的一个标签及其可用的搜索入口。
 */
export interface GalleryTag {
  /**
   * 显示给用户的文字。
   */
  label: string;
  /**
   * 站点用于区分语言、人物或作品等标签的命名空间。
   */
  namespace?: string;
  /**
   * 用于查词或标记这条记录的稳定键。
   */
  key?: string;
  /**
   * 指向这条记录对应的站内地址。
   */
  href?: string;
  /**
   * 放进搜索框后只匹配这个标签的搜索条件。
   */
  searchTerm?: string;
}

/**
 * 评论正文里的一段文字，可带链接。
 */
export interface GalleryCommentPart {
  /**
   * 这段内容应显示的文字。
   */
  text: string;
  /**
   * 指向这条记录对应的站内地址。
   */
  href?: string;
}

/**
 * 一条原站评论及其作者、时间和正文。
 */
export interface GalleryComment {
  /**
   * 站点或当前导航提供的稳定标识，用来匹配同一条记录。
   */
  id: string;
  /**
   * 评论者显示的名字。
   */
  author: string;
  /**
   * 站点显示的发布时间。
   */
  posted: string;
  /**
   * 评论正文，保留文字与链接的原始顺序。
   */
  body: GalleryCommentPart[];
  /**
   * 站点提供的评论评分。
   */
  score?: number;
}

/**
 * 已经加载的评论以及剩余分页的信息。
 */
export interface GalleryComments {
  /**
   * 当前响应中已经解析出的条目。
   */
  items: GalleryComment[];
  /**
   * 站点提供的总数量，可能尚未读取。
   */
  total?: number;
  /**
   * 继续读取后续评论使用的地址。
   */
  moreHref?: string;
}

/**
 * 原站的收藏入口：可能打开管理窗口，也可能直接提交。
 */
export type GalleryFavorite =
  | {
      /**
       * 原站确认的收藏状态。
       */
      saved: boolean;
      /**
       * 原站用来选择收藏分类或编辑备注的窗口地址。
       */
      href: string;
    }
  | {
      /**
       * 原站确认的收藏状态。
       */
      saved: boolean;
      /**
       * 提交变更，并返回站点确认的结果。
       *
       * @param saved 希望提交给站点的收藏状态。
       * @return 站点确认的最终收藏状态。
       * @throws 登录已失效、网络请求失败或原站响应无法确认时抛出。
       */
      submit: (saved: boolean) => Promise<boolean>;
    };

/**
 * 画廊详情，包括元数据、标签、缩略图和可用操作。
 */
export interface GalleryPage extends GallerySummary, PageLinks {
  /**
   * 区分页面类型或要执行的操作。
   */
  kind: "gallery";
  /**
   * 原站提供的另一语言标题。
   */
  subtitle: string;
  /**
   * 上传画廊的用户显示名。
   */
  uploader: string;
  /**
   * 画廊的语言标记。
   */
  language: string;
  /**
   * 站点显示的画廊评分。
   */
  rating: string;
  /**
   * 原站给这个画廊或分组提供的标签。
   */
  tags: GalleryTag[];
  /**
   * 从详情页取得的正文缩略图。
   */
  thumbnails: Thumbnail[];
  /**
   * 详情页带来的首批评论和分页信息。
   */
  comments?: GalleryComments;
  /**
   * 这个画廊可用的原站收藏操作。
   */
  favorite?: GalleryFavorite;
}

/**
 * 阅读器中的一张正文图片及其来源。
 */
export interface ReaderFrame {
  /**
   * 指向这条记录对应的站内地址。
   */
  href: string;
  /**
   * 图片资源地址。
   */
  image: string;
  /**
   * 正文图加载失败时，重新取当前页图片使用的地址。
   */
  reloadHref?: string;
  /**
   * 站点提供的原始分辨率图片入口。
   */
  originalHref?: string;
  /**
   * 宽度，单位为像素。
   */
  width?: number;
  /**
   * 高度，单位为像素。
   */
  height?: number;
  /**
   * 从 1 开始的正文页码。
   */
  index: number;
}

/**
 * 阅读页返回的图片、页码和相邻内容的信息。
 */
export interface ReaderPage extends PageLinks {
  /**
   * 区分页面类型或要执行的操作。
   */
  kind: "reader";
  /**
   * 界面显示的标题。
   */
  title: string;
  /**
   * 图片资源地址。
   */
  image: string;
  /**
   * 宽度，单位为像素。
   */
  width?: number;
  /**
   * 高度，单位为像素。
   */
  height?: number;
  /**
   * 从 1 开始的正文页码。
   */
  index: number;
  /**
   * 站点报告的正文总页数，未知时为零。
   */
  total: number;
  /**
   * 对应的画廊信息或返回详情页的地址。
   */
  gallery?: string;
  /**
   * 可直接打开的第一页地址。
   */
  first?: string;
  /**
   * 当前已经加载的正文帧。
   */
  frames?: ReaderFrame[];
}

/**
 * 用户在原站给一个标签设置的偏好。
 */
export interface TagPreferences {
  /**
   * 原站是否按这个标签跟踪画廊。
   */
  watched: boolean;
  /**
   * 原站的默认筛选是否隐藏带这个标签的画廊。
   */
  hidden: boolean;
  /**
   * 标签使用的颜色字符串。
   */
  color: string;
  /**
   * 原站用于计算标签匹配权重的数值。
   */
  weight: number;
}

/**
 * 原站标签管理列表中的一条记录。
 */
export interface ManagedTag extends TagPreferences {
  /**
   * 站点或当前导航提供的稳定标识，用来匹配同一条记录。
   */
  id: string;
  /**
   * 站点标签全名或适配器名称。
   */
  name: string;
}

/**
 * 标签管理页支持的新增、编辑、移动和删除操作。
 */
export type TagChange =
  | ({
      /**
       * 区分页面类型或要执行的操作。
       */
      kind: "add";
      /**
       * 站点标签全名或适配器名称。
       */
      name: string;
    } & TagPreferences)
  | ({
      /**
       * 区分页面类型或要执行的操作。
       */
      kind: "edit";
      /**
       * 站点或当前导航提供的稳定标识，用来匹配同一条记录。
       */
      id: string;
    } & TagPreferences)
  | {
      /**
       * 区分页面类型或要执行的操作。
       */
      kind: "move";
      /**
       * 待操作的标签或记录编号列表。
       */
      ids: string[];
      /**
       * 批量移动时要存入的目标分组。
       */
      target: string;
    }
  | {
      /**
       * 区分页面类型或要执行的操作。
       */
      kind: "remove";
      /**
       * 待操作的标签或记录编号列表。
       */
      ids: string[];
    };

/**
 * 站点标签管理页的当前分组、条目和提交入口。
 */
export interface TagsPage {
  /**
   * 区分页面类型或要执行的操作。
   */
  kind: "tags";
  /**
   * 界面显示的标题。
   */
  title: string;
  /**
   * 该页面提供的全部标签分组及其入口。
   */
  groups: {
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
  }[];
  /**
   * 现在正在浏览或编辑的分组 ID。
   */
  activeGroup: string;
  /**
   * 当前分组是否在原站启用。
   */
  groupEnabled: boolean;
  /**
   * 未单独指定标签颜色时使用的分组颜色。
   */
  defaultColor: string;
  /**
   * 原站给这个画廊或分组提供的标签。
   */
  tags: ManagedTag[];
  /**
   * 当前分组是否允许添加标签。
   */
  canAdd: boolean;
  /**
   * 当前分组是否允许修改已有标签。
   */
  canEdit: boolean;
  /**
   * 提交变更，并返回站点确认的结果。
   *
   * @param change 要对当前标签分组执行的操作。
   * @return 操作后的最新标签管理页面。
   * @throws 站点拒绝变更、请求失败或无法确认结果时抛出。
   */
  submit: (change: TagChange) => Promise<TagsPage>;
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
 * 一条标签建议，以及选择它以后要填入的搜索文本。
 */
export interface TagCompletion {
  /**
   * 用于查词或标记这条记录的稳定键。
   */
  key: string;
  /**
   * 显示给用户的文字。
   */
  label: string;
  /**
   * 选中建议后完整填回搜索框的文本。
   */
  query: string;
  /**
   * 采用与浏览器输入框相同的字符串索引记录光标位置。
   */
  caret: number;
}

/**
 * 按当前输入和光标位置异步获取候选标签。
 *
 * @param query 搜索框里的完整文本。
 * @param caret 光标所在的字符位置。
 * @param signal 输入改变时用于取消旧请求的信号。
 * @return 可以直接填入输入框的候选项。
 * @throws 站点查询失败、响应格式错误或请求被取消时抛出。
 */
export type CompleteTags = (query: string, caret: number, signal: AbortSignal) => Promise<TagCompletion[]>;

/**
 * 本地标签词库提供的翻译和搜索接口。
 */
export interface TagDirectory {
  /**
   * 取标签在中文词库中的译名，找不到时返回空值。
   *
   * @param key 可在词库查找的标签键。
   * @return 找到的中文译名，未收录时返回空值。
   */
  translate: (key: string) => string | undefined;
  /**
   * 用当前文本在本地词库中生成候选标签。
   *
   * @param query 搜索框里的完整输入。
   * @param caret 当前光标位置。
   * @return 可以替换当前输入位置的标签建议。
   */
  complete: (query: string, caret: number) => TagCompletion[];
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
