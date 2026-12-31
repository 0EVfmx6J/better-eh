/**
 * 这台设备可以分别启用的远程存储能力。
 */
export interface SyncFeatures {
  /**
   * 同步搜索历史。
   */
  searchHistory: boolean;
  /**
   * 同步常用搜索的名称、条件和排列顺序。
   */
  savedSearches: boolean;
  /**
   * 按站点同步选词偏好。
   */
  tagPicks: boolean;
  /**
   * 同步浏览历史。
   */
  readingHistory: boolean;
  /**
   * 同步续读进度。
   */
  readingProgress: boolean;
  /**
   * 同步稍后阅读。
   */
  readLater: boolean;
  /**
   * 使用同步服务的图片缓存。
   */
  imageCache: boolean;
  /**
   * 使用同步服务的页面缓存。
   */
  pageCache: boolean;
}
