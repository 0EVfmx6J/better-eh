/**
 * 一次标签选择及其累计权重。
 */
export interface TagPick {
  /**
   * 输入时的前缀和命名空间。
   */
  prefix: string;
  /**
   * 实际选择的标签。
   */
  key: string;
  /**
   * 上次选中时间。
   */
  time: number;
  /**
   * 随时间递减的次数。
   */
  count: number;
}

/**
 * 当前站点学习的选词偏好。
 */
export interface TagPreferences {
  /**
   * 本站上次主动清空记录的时间。
   */
  clearedAt: number;
  /**
   * 最近选择的前缀和标签。
   */
  picks: TagPick[];
}
