import type { ReadingGallery, ReadingHistoryEntry } from "@better-eh/core";
import { mergeReadingHistory, partitionRecent } from "@better-eh/core/history";

/**
 * 在本地记录访问并按最近访问时间保留历史。
 *
 * @param history 当前的浏览历史。
 * @param gallery 这次访问的画廊。
 * @param visitedAt 本次操作时间。
 * @return 更新后的浏览历史。
 */
export function visitLocally(
  history: ReadingHistoryEntry[],
  gallery: ReadingGallery,
  visitedAt: number,
): ReadingHistoryEntry[] {
  const { href } = gallery;
  const old = history.find((entry) => entry.gallery.href === href);
  const recent = mergeReadingHistory({ gallery, visitedAt }, old);
  return partitionRecent("history", [recent, ...history.filter((entry) => entry.gallery.href !== href)]).retained;
}
