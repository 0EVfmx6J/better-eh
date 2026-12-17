import type { GallerySummary } from "./gallery";
import type { PageLinks } from "./site";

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
