import type { PageLinks } from "./site";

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
   * 列表卡片上的语言图标，由提供此标记的站点解析。
   */
  languageFlag?: {
    /**
     * 原站的国旗图标地址。
     */
    src: string;
    /**
     * 界面显示的语言名称。
     */
    label: string;
  };
  /**
   * 原站在列表里为当前用户高亮的标签。
   */
  highlightedTags?: GalleryTag[];
  /**
   * 列表显示的五星制评分，支持半星。
   */
  stars?: number;
  /**
   * 原站为整组星星指定的不透明度，未指定时按正常亮度显示。
   */
  starOpacity?: number;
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
   * 原站提供这批缩略图的详情地址。
   */
  galleryPageHref?: string;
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
 * 画廊上的一个标签及其可用的搜索入口。
 */
export interface GalleryTag {
  /**
   * 显示给用户的文字。
   */
  label: string;
  /**
   * 原站高亮标签使用的文字颜色。
   */
  color?: string;
  /**
   * 原站高亮标签使用的背景色。
   */
  backgroundColor?: string;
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
  /**
   * 共享页面的收藏需要由当前原站会话确认。
   */
  favoriteNeedsRefresh?: boolean;
}
