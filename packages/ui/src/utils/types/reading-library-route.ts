/**
 * 标识历史或稍后阅读分组。
 */
export type LibrarySection = "history" | "later";

/**
 * 仅由用户脚本提供、无需向站点请求的阅读库页面。
 */
export interface LibraryPage {
  /**
   * 区分页面类型或要执行的操作。
   */
  kind: "library";
  /**
   * 指明操作或当前页面所属的阅读库分组。
   */
  section: LibrarySection;
  /**
   * 界面显示的标题。
   */
  title: string;
}
