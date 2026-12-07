import type { TagCompletion, TagCompletionContext } from "./types/tag-completion";

function normalize(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

function searchable(value: string) {
  const text = normalize(value);
  return { text, compact: text.replaceAll(" ", "") };
}

/**
 * 构造可供标签词库搜索和显示的词条。
 *
 * @param namespace 站点标签所属的命名空间。
 * @param key 用于识别标签的规范键或提取条目去重键的函数。
 * @param name 站点标签原名。
 * @param label 界面显示的标签译名或原名。
 * @return 用于查找和显示的标签词库记录。
 */
export function tagSearchEntry(namespace: string, key: string, name: string, label: string) {
  return { namespace, key, label, name: searchable(name), translation: searchable(label) };
}

function matchScore(value: ReturnType<typeof searchable>, needle: ReturnType<typeof searchable>): number {
  if (value.text === needle.text) {
    return 0;
  }
  if (value.compact === needle.compact) {
    return 1;
  }
  const length = Math.min(value.text.length, 99);
  if (value.text.startsWith(needle.text)) {
    return 100 + length;
  }
  if (value.compact.startsWith(needle.compact)) {
    return 200 + length;
  }
  if (value.text.includes(needle.text)) {
    return 300 + length;
  }
  return value.compact.includes(needle.compact) ? 400 + length : Infinity;
}

/**
 * 在词库中查找匹配项并生成可以直接填回搜索框的建议。
 *
 * @param entries 用于查找建议的词库条目。
 * @param contexts 按输入片段计算出的补全上下文。
 * @param frequencies 用于对同类匹配排序的标签频次。
 * @return 排序且去重后可以填写到搜索框的候选。
 */
export function completeTagEntries(
  entries: readonly ReturnType<typeof tagSearchEntry>[],
  contexts: readonly TagCompletionContext[],
  frequencies?: ReadonlyMap<string, number>,
): TagCompletion[] {
  for (const { namespace, needle, phrase, replace } of contexts) {
    const term = searchable(needle);
    if (!term.text) {
      continue;
    }
    const best: {
      /**
       * 参与补全排序的候选结果。
       */
      option: TagCompletion;
      /**
       * 描述文本匹配方式和长度的分值，越小越接近输入。
       */
      score: number;
      /**
       * 区分精确、前缀和包含等匹配方式。
       */
      tier: number;
      /**
       * 上游统计中标签出现的次数。
       */
      frequency: number;
    }[] = [];
    for (const entry of entries) {
      if (namespace && entry.namespace !== namespace) {
        continue;
      }
      // 候选短语可能横跨多个独立条件，只在词库完全匹配或前缀匹配时才替换。
      const score = Math.min(matchScore(entry.name, term), matchScore(entry.translation, term));
      if (phrase && score >= 200) {
        continue;
      }
      if (!Number.isFinite(score)) {
        continue;
      }
      // 精确、前缀和包含等匹配方式优先。同类匹配再按频次和文本长度排列。
      const tier = score < 100 ? score : Math.floor(score / 100) + 1;
      const frequency = frequencies?.get(entry.key) ?? 0;
      const rank = best.findIndex(
        (result) => (tier - result.tier || result.frequency - frequency || score - result.score) < 0,
      );
      if (rank < 0 && best.length === 8) {
        continue;
      }
      const option = replace(entry.key, entry.label);
      if (!option) {
        continue;
      }
      best.splice(rank < 0 ? best.length : rank, 0, { option, score, tier, frequency });
      if (best.length > 8) {
        best.pop();
      }
    }
    if (best.length) {
      return best.map(({ option }) => option);
    }
  }
  return [];
}
