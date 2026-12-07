import type { ReadLaterEntry, SyncRecord } from "@better-eh/core";

/**
 * 从同步快照提取稍后阅读。
 *
 * @param records 当前已应用的记录。
 * @return 按保存时间排序的稍后阅读列表。
 */
export function syncedReadLater(records: Iterable<SyncRecord>): ReadLaterEntry[] {
  return [...records]
    .sort((a, b) => b.revision - a.revision)
    .flatMap(({ entry }) => (entry && "savedAt" in entry ? [entry] : []))
    .sort((a, b) => b.savedAt - a.savedAt);
}
