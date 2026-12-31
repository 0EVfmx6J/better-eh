import type { SyncCollection, SyncRecord, SyncScope } from "@better-eh/core";

/**
 * 获取可能向订阅范围提供记录的数据库集合。
 *
 * @param scope 当前同步开关，旧客户端不传这个字段。
 * @return 需要在分页查询中考虑的集合。
 */
export function scopedCollections(scope: SyncScope | undefined): SyncCollection[] {
  if (!scope) {
    return ["search", "history", "later"];
  }
  const collections: SyncCollection[] = [];
  if (scope.searchHistory) {
    collections.push("search");
  }
  if (scope.tagPicks) {
    collections.push("tag-picks");
  }
  if (scope.savedSearches) {
    collections.push("saved-searches");
  }
  if (scope.readingHistory || scope.readingProgress) {
    collections.push("history");
  }
  if (scope.readingProgress) {
    collections.push("progress");
  }
  if (scope.readLater) {
    collections.push("later");
  }
  return collections;
}

/**
 * 根据客户端选择返回记录，旧客户端只接收原有集合。
 *
 * @param record 待读取的站点记录。
 * @param scope 客户端打开的同步开关。
 * @param progressAt 历史记录内嵌进度的更新时间。
 * @param hasProgress 该画廊已有独立进度记录或删除标记。
 * @return 当前客户端需要接收的记录。
 */
export function scopeRecord(
  record: SyncRecord,
  scope: SyncScope | undefined,
  progressAt: number | null,
  hasProgress: boolean,
): SyncRecord[] {
  const { collection, entry, key, revision } = record;
  if (collection === "tag-picks") {
    return scope?.tagPicks ? [record] : [];
  }
  if (collection === "saved-searches") {
    return scope?.savedSearches ? [record] : [];
  }
  if (!scope) {
    return collection === "progress" ? [] : [record];
  }
  if (collection === "search") {
    return scope.searchHistory ? [record] : [];
  }
  if (collection === "later") {
    return scope.readLater ? [record] : [];
  }
  if (collection === "progress") {
    return scope.readingProgress ? [record] : [];
  }
  const { progress, ...visit } = entry && "visitedAt" in entry ? entry : { progress: undefined };
  const scoped: SyncRecord[] = [];
  if (scope.readingHistory) {
    scoped.push({ ...record, entry: "visitedAt" in visit ? visit : null });
  }
  if (scope.readingProgress && !hasProgress && (progress || !entry)) {
    scoped.push({
      collection: "progress",
      key,
      revision,
      entry: progress && "visitedAt" in visit ? { progress, progressAt: progressAt ?? visit.visitedAt } : null,
    });
  }
  return scoped;
}
