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
