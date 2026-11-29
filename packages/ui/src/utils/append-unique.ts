/**
 * 按指定键追加新条目，保留原有顺序并跳过重复项。
 *
 * @param current 已经存在的条目，追加时保留它们的顺序。
 * @param incoming 这一批新加载的候选条目。
 * @param key 用于识别标签的规范键或提取条目去重键的函数。
 * @return 原有条目加上首次出现的新条目。
 */
export function appendUnique<T>(current: T[], incoming: T[], key: (item: T) => string): T[] {
  const seen = new Set(current.map(key));
  return current.concat(
    incoming.filter((item) => {
      const itemKey = key(item);
      if (seen.has(itemKey)) {
        return false;
      }
      seen.add(itemKey);
      return true;
    }),
  );
}
