import type { ReaderHistoryAnchor, ReaderSection } from "../../utils/types/reader-frames";

/**
 * 一条浏览器历史记录所需的阅读页、章节和滚动锚点。
 */
export interface ReaderSnapshot {
  /**
   * 用于读取或恢复该记录的页面地址。
   */
  url: string;
  /**
   * 恢复位置时要对齐的画廊卡片或阅读页。
   */
  anchor: ReaderHistoryAnchor;
  /**
   * 在当前章节前仍保留在阅读器里的章节。
   */
  earlier: readonly ReaderSection[];
  /**
   * 已加载内容末尾的章节数据。
   */
  tail: ReaderSection;
}
