import type { TagPick, TagPreferences } from "./types/tag-picks";

/**
 * 选词偏好同步使用的类型。
 */
export type { TagPick, TagPreferences } from "./types/tag-picks";
/**
 * 按前缀、标签保留最近的学习结果，重复拉取不累计权重。
 *
 * @param left 当前设备的偏好。
 * @param right 另一份偏好。
 * @return 排除过期记录和已清空记录的合并结果。
 */
export function mergeTagPicks(left: TagPreferences, right: TagPreferences): TagPreferences {
  const clearedAt = Math.max(left.clearedAt, right.clearedAt);
  const cutoff = Math.max(clearedAt, Date.now() - 90 * 86400000);
  const values = new Map<string, TagPick>();
  for (const pick of [...left.picks, ...right.picks]) {
    if (pick.time <= cutoff) {
      continue;
    }
    const id = JSON.stringify([pick.prefix, pick.key]);
    const old = values.get(id);
    if (!old || old.time < pick.time || (old.time === pick.time && old.count < pick.count)) {
      values.set(id, pick);
    }
  }
  const picks = [...values.values()]
    .sort((a, b) => b.time - a.time || a.key.localeCompare(b.key, "en") || a.prefix.localeCompare(b.prefix, "en"))
    .slice(0, 256);
  return { clearedAt, picks };
}
