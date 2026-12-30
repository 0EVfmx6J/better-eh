import type { GallerySummary } from "./gallery";
import type { PageLinks } from "./site";

/**
 * 一批搜索结果的跳转起点。时间跳转沿用该批结果两端的原站游标。
 */
export type CatalogJump =
  | (PageLinks & {
      /**
       * 按日期或时间间隔跳转。
       */
      kind: "time";
      /**
       * 原站支持的最早日期。
       */
      min: string;
      /**
       * 可选择的最晚日期。
       */
      max: string;
    })
  | {
      /**
       * 按页码跳转。
       */
      kind: "page";
      /**
       * 当前批次对应的页码，从一开始。
       */
      page: number;
      /**
       * 原站分页栏给出的末页。
       */
      total: number;
    };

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
 * 站点中可浏览或搜索画廊的列表页。
 */
export interface CatalogPage extends PageLinks {
  /**
   * 站点关注的画廊列表。
   */
  watched?: boolean;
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
   * 原站给出的结果统计，可能包含本页过滤数量。
   */
  resultSummary?: string;
  /**
   * 该列表无结果时单独使用的提示。
   */
  emptyMessage?: string;
  /**
   * 当前页面可用的分类筛选项。
   */
  categories: Category[];
  /**
   * 顶部入口始终对应第一批结果。
   */
  jump?: CatalogJump;
  /**
   * 连续加载后，页尾入口对应最后一批结果。null 表示该批没有跳转入口。
   */
  tailJump?: CatalogJump | null;
  /**
   * 原站支持的搜索排序，按展示顺序排列。
   */
  searchSort?: {
    /**
     * 排序方式，对应界面的本地化名称。
     */
    order: "recent" | "today" | "week" | "allTime";
    /**
     * 当前搜索按此方式排序后的第一页。
     */
    href: string;
    /**
     * 当前结果是否使用此排序。
     */
    selected: boolean;
  }[];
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
