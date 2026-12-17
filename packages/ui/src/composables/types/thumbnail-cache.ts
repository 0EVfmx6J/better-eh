/**
 * 一张详情缩略图下方显示的缓存信息。
 */
export interface ThumbnailCacheStatus {
  /**
   * 当前选择的缓存来源下，这一页的状态。
   */
  status: "unknown" | "empty" | "queued" | "saving" | "partial" | "complete" | "failed";
  /**
   * 卡片中紧邻页码的短文案。
   */
  label: string;
  /**
   * 包含设备和缺失资源的完整说明。
   */
  description: string;
  /**
   * 正文已缓存，仅需修复缩略图时给出独立操作。
   */
  retryPreview?: boolean;
  /**
   * 已保存的阅读页、正文图片项数，未完成时用来显示进度条。
   */
  steps?: number;
}
