import type { ReadingGallery, ReadingHistoryEntry } from "./types/reading-library";

const capacity = { search: 8, history: 500, progress: 500 } as const;

/**
 * 按容量划分已经按保留顺序排列的记录。
 *
 * @param collection 适用的历史集合。
 * @param ordered 已按从新到旧排列的记录。
 * @return 保留的记录和超出容量的记录。
 */
export function partitionRecent<T>(collection: keyof typeof capacity, ordered: readonly T[]) {
  const limit = capacity[collection];
  return { retained: ordered.slice(0, limit), evicted: ordered.slice(limit) };
}

/**
 * 用已有信息补全画廊封面和总页数。
 *
 * @param gallery 优先保留的画廊信息。
 * @param previous 用于补全的已有画廊信息。
 * @return 合并后的画廊信息。
 */
export function mergeReadingGallery(gallery: ReadingGallery, previous?: ReadingGallery): ReadingGallery {
  return { ...gallery, cover: gallery.cover ?? previous?.cover, pages: gallery.pages || previous?.pages || 0 };
}

/**
 * 合并一次浏览及可选的续读页码。
 *
 * @param entry 本次记录的浏览。
 * @param previous 同一画廊的旧记录。
 * @param useIncomingVisit 本次浏览是否应更新访问时间和来源。
 * @param useIncomingProgress 本次浏览是否可更新续读。
 * @return 应保留的画廊浏览记录。
 */
export function mergeReadingHistory(
  entry: ReadingHistoryEntry,
  previous?: ReadingHistoryEntry,
  useIncomingVisit = true,
  useIncomingProgress = true,
): ReadingHistoryEntry {
  const newest = useIncomingVisit ? entry : (previous ?? entry);
  const oldest = newest === entry ? previous : entry;
  return {
    ...newest,
    gallery: mergeReadingGallery(newest.gallery, oldest?.gallery),
    progress: (useIncomingProgress ? entry.progress : undefined) ?? previous?.progress,
  };
}
