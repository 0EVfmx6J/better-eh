import type { ReadLaterEntry, ReadingGallery, ReadingLibrary } from "@better-eh/core";
import { mergeReadingGallery } from "@better-eh/core/history";

/**
 * 将一批画廊加入本地稍后阅读。
 *
 * @param library 当前阅读库。
 * @param galleries 要添加的画廊。
 * @param savedAt 本次保存时间。
 * @return 更新后的稍后阅读列表。
 */
export function saveLocally(
  library: ReadingLibrary,
  galleries: readonly ReadingGallery[],
  savedAt: number,
): ReadLaterEntry[] {
  const saved = new Set(library.later.map((entry) => entry.gallery.href));
  const visited = new Map(library.history.map((entry) => [entry.gallery.href, entry.gallery]));
  const added: ReadLaterEntry[] = [];
  for (const gallery of galleries) {
    if (!saved.has(gallery.href)) {
      saved.add(gallery.href);
      added.push({ gallery: mergeReadingGallery(gallery, visited.get(gallery.href)), savedAt });
    }
  }
  return added.length ? added.concat(library.later) : library.later;
}
