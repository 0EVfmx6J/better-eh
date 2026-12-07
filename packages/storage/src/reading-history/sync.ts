import type { ReadingHistoryEntry, SyncRecord } from "@better-eh/core";

/**
 * 从同步快照提取按访问时间排序的浏览历史。
 *
 * @param records 当前已应用的记录。
 * @return 已同步的浏览历史。
 */
export function syncedReadingHistory(records: Iterable<SyncRecord>): ReadingHistoryEntry[] {
  return [...records]
    .sort((a, b) => b.revision - a.revision)
    .flatMap(({ entry }) => (entry && "visitedAt" in entry ? [entry] : []))
    .sort((a, b) => b.visitedAt - a.visitedAt);
}
