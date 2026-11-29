import type { TagCompletion } from "./types";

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

/**
 * 描述当前要查找的标签及补全后如何改写搜索框。
 */
export interface TagCompletionContext {
  /**
   * 站点用于区分语言、人物或作品等标签的命名空间。
   */
  namespace?: string;
  /**
   * 用来匹配标签正文的搜索片段。
   */
  needle: string;
  /**
   * 这次候选补全是否跨过空白、包含多个词。
   */
  phrase: boolean;
  /**
   * 接受词条后返回新的输入文本和光标位置。
   *
   * @param key 词库中的标签键。
   * @param label 在建议列表里显示的标签名。
   * @return 替换后要填写的建议，已存在该词时返回空值。
   */
  replace: (key: string, label: string) => TagCompletion | undefined;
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
 * @return 排序且去重后可以填写到搜索框的候选。
 */
export function completeTagEntries(
  entries: readonly ReturnType<typeof tagSearchEntry>[],
  contexts: readonly TagCompletionContext[],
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
       * 站点提供的评论评分。
       */
      score: number;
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
      if (!Number.isFinite(score) || score >= (best[7]?.score ?? Infinity)) {
        continue;
      }
      const option = replace(entry.key, entry.label);
      if (!option) {
        continue;
      }
      const rank = best.findIndex((result) => result.score > score);
      best.splice(rank < 0 ? best.length : rank, 0, { option, score });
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
