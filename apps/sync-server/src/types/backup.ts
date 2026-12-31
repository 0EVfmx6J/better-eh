import type Database from "better-sqlite3";

/**
 * 缓存目录中实际存在的资源。
 */
export interface CacheEntry {
  /**
   * 缓存根目录内的相对文件名。
   */
  name: string;
  /**
   * 已保存的图片字节数。
   */
  size: number;
  /**
   * 文件的写入时间，替换时保留淘汰顺序。
   */
  writtenAt: number;
  /**
   * 上次核对通过的磁盘文件状态，文件改变后重新读取并计算摘要。
   */
  verifiedAt?: number;
  /**
   * 阅读页校验通过后只保存总页数，后续汇总无需重复解析正文快照。
   */
  readerTotal?: number;
}

/**
 * 仅在缓存队列的独占操作中使用。
 */
export interface CacheSnapshot {
  /**
   * 实际缓存路径。
   */
  directory: string;
  /**
   * 已缓存的文件及其逻辑键。
   */
  entries: ReadonlyMap<string, CacheEntry>;
  /**
   * 最大缓存容量。
   */
  maxBytes: number;
  /**
   * 业务记录和文件索引的数据库。
   */
  db: Database.Database;
}

/**
 * 后台导入导出的进度。
 */
export interface BackupJob {
  /**
   * 服务器生成的一次性任务标识。
   */
  id: string;
  /**
   * 隔离的工作目录。
   */
  root: string;
  /**
   * 当前步骤。
   */
  phase: "upload" | "prepare" | "pack" | "download" | "validate" | "apply" | "done" | "failed";
  /**
   * 当前步骤完成数量。
   */
  done: number;
  /**
   * 当前步骤的总量。
   */
  total: number;
  /**
   * 覆盖或者合并。
   */
  mode?: "replace" | "merge";
  /**
   * 协作式取消。
   */
  signal: AbortSignal;
}
