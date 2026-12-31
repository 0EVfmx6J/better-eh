import type { SyncChange, SyncCollection, SyncEntry, SyncRecord } from "@better-eh/core";
import { mergeReadingHistory } from "@better-eh/core/history";

/**
 * 将上传操作转换为指定集合和键的写入。
 *
 * @param change 客户端提交的一条变更。
 * @return 写入目标、同步内容和客户端看到的版本。
 */
export function identifyChange(change: SyncChange) {
  const { id, baseRevision } = change;
  const target = (collection: SyncCollection, key: string, entry: SyncEntry) => ({
    id,
    baseRevision,
    collection,
    key,
    entry,
    initial: "initial" in change && change.initial === true,
  });

  switch (change.type) {
    case "put-search":
      return target("search", change.term, { searchedAt: change.searchedAt, sourceDevice: change.sourceDevice });
    case "put-tag-picks":
      return target("tag-picks", "picks", change.entry);
    case "put-saved-searches":
      return target("saved-searches", "groups", change.entry);
    case "clear-search":
      return target("search", "", null);
    case "put-history":
      return target("history", change.entry.gallery.href, change.entry);
    case "delete-history":
      return target("history", change.href, null);
    case "put-progress":
      return target("progress", change.href, change.entry);
    case "delete-progress":
      return target("progress", change.href, null);
    case "put-later":
      return target("later", change.entry.gallery.href, change.entry);
    case "delete-later":
      return target("later", change.href, null);
  }
}

/**
 * 以操作时间合并历史，同一次详情访问可以保留先前的阅读进度。
 *
 * @param entry 准备保存的记录内容。
 * @param previous 服务端在同一键上保存的记录。
 * @return 应保存的内容和最近一次有页码的访问时间。
 */
export function mergeEntry(
  entry: SyncEntry,
  previous?: SyncRecord & {
    /**
     * 历史记录最后一次写入具体阅读页的时间。
     */
    progressAt: number | null;
  },
) {
  const old = previous?.entry;
  const progressAt = previous?.progressAt ?? null;
  if (entry && old && "progressAt" in entry && "progressAt" in old && entry.progressAt <= old.progressAt) {
    return { entry: old, progressAt };
  }
  if (entry && old && "searchedAt" in entry && "searchedAt" in old && entry.searchedAt <= old.searchedAt) {
    return { entry: old, progressAt };
  }
  if (entry && old && "savedAt" in entry && "savedAt" in old) {
    return { entry: old, progressAt };
  }
  if (entry && old && "visitedAt" in entry && "visitedAt" in old) {
    const updateProgress = Boolean(entry.progress && (progressAt === null || entry.visitedAt >= progressAt));
    return {
      entry: mergeReadingHistory(entry, old, entry.visitedAt >= old.visitedAt, updateProgress),
      progressAt: updateProgress ? entry.visitedAt : progressAt,
    };
  }
  return { entry, progressAt: entry && "visitedAt" in entry && entry.progress ? entry.visitedAt : null };
}
