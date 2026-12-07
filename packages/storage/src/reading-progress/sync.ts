import type { ReadingProgress, SyncRecord } from "@better-eh/core";

/**
 * 从启用的同步记录中提取续读位置。
 *
 * @param records 续读位置集合。
 * @return 按画廊地址索引的续读位置。
 */
export function syncedProgress(records: Iterable<SyncRecord>): Record<string, ReadingProgress> {
  return Object.fromEntries(
    [...records].flatMap(({ key, entry }) => (entry && "progressAt" in entry ? [[key, entry.progress]] : [])),
  );
}
