import type { ReadingLibrary, ReadingProgress } from "@better-eh/core";
import { partitionRecent } from "@better-eh/core/history";

/**
 * 读取本机续读位置，包括早期附在浏览历史里的记录。
 *
 * @param library 当前本地阅读库。
 * @return 按画廊地址索引的续读位置。
 */
export function localProgress(library: ReadingLibrary): Record<string, ReadingProgress> {
  if (library.progress) {
    return library.progress;
  }
  return Object.fromEntries(
    [...library.history].reverse().flatMap(({ gallery, progress }) => (progress ? [[gallery.href, progress]] : [])),
  );
}

/**
 * 保存单独的本机进度，并限制保留数量。
 *
 * @param library 当前本地阅读库。
 * @param href 续读位置所属的画廊地址。
 * @param progress 当前的续读位置。
 * @return 更新后的进度记录。
 */
export function writeLocalProgress(library: ReadingLibrary, href: string, progress: ReadingProgress) {
  const previous = Object.entries(library.progress ?? {}).filter(([key]) => key !== href);
  return Object.fromEntries(
    partitionRecent("progress", [...previous, [href, progress] as const].reverse()).retained.reverse(),
  );
}
