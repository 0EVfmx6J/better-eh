/**
 * 一组用户命名并保存的搜索条件。
 */
export interface SavedSearch {
  /**
   * 站点内唯一的组合名称。
   */
  name: string;
  /**
   * 组合内的完整查询语句。
   */
  query: string;
}

/**
 * 本地优先的常用搜索，数组顺序就是界面展示顺序。
 */
export interface SavedSearchRepository {
  /**
   * 读取本机保存的组合。
   *
   * @return 当前站点的有序组合列表。
   */
  read(): SavedSearch[];
  /**
   * 保存修改，避免覆盖其他标签页刚写入的内容。
   *
   * @param previous 编辑前的列表。
   * @param next 编辑后的列表。
   * @return 完成本地写入。
   */
  save(previous: SavedSearch[], next: SavedSearch[]): void;
  /**
   * 与远程服务交换本地未提交的更改和其他设备的更新。
   *
   * @return 远端确认后完成的同步任务。
   */
  refresh?: () => Promise<void>;
  /**
   * 接收本地其他标签页的更改。
   *
   * @param listener 其他页面更新后的通知方法。
   * @return 取消订阅的方法。
   */
  subscribe(listener: () => void): () => void;
}
