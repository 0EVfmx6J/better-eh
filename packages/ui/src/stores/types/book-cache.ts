import type { BookProgress, ReadingGallery, ServerBookProgress } from "@better-eh/core";

/**
 * 一个画廊在当前标签页中的缓存任务。
 */
export interface BookTask {
  /**
   * 缓存前从卡片获得的画廊，开始后以详情页为准。
   */
  gallery: ReadingGallery;
  /**
   * 当前任务在本机队列中的状态。
   */
  status: "partial" | "queued" | "saving" | "paused" | "failed" | "complete";
  /**
   * 仅展示已写入的进度，排队时可能还没有记录。
   */
  progress?: BookProgress;
  /**
   * 指定页码的任务可追加页码，省略时处理整本画廊。
   */
  selection?: readonly number[];
  /**
   * 当前批次的长度，超过此位置的是下载过程中追加的页码。
   */
  batchSize?: number;
  /**
   * 本机当前正在处理的正文页，暂停或切换至校验时清空。
   */
  activePage?: number;
  /**
   * 当前连接最近一次核对或补传的进度。
   */
  server?: ServerBookProgress;
  /**
   * 失败原因，可由用户重试。
   */
  error?: string;
}
