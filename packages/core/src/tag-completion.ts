import { processTagRows } from "./tag-directory";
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
  const original = searchable(name);
  return { namespace, key, label, name: original, translation: label === name ? original : searchable(label) };
}

type TagEntry = ReturnType<typeof tagSearchEntry>;
type TagIndex = (needle: string, prefixOnly: boolean, initials?: boolean) => readonly TagEntry[];
const limit = 8;

/**
 * 按词库顺序拼接去空格的原名和译名，先用字符串查找缩小评分范围。
 *
 * @param entries 由站点按默认排序生成的词条。
 * @return 根据已标准化的搜索片段取得待评分词条的方法。
 */
export async function createTagIndex(entries: readonly TagEntry[]): Promise<TagIndex> {
  // 标准化后的片段没有空白，以换行分隔各个名称，也能用换行定位前缀。
  const parts: string[] = [""];
  const abbreviations = new Map<string, TagEntry[]>();
  const ends = new Uint32Array(entries.length);
  let size = 0;
  let row = 0;
  await processTagRows(entries, (entry) => {
    const { name, translation } = entry;
    if (name.text.includes(" ")) {
      const initials = name.text
        .split(" ")
        .map((word) => word[0])
        .join("");
      const matches = abbreviations.get(initials) ?? [];
      matches.push(entry);
      abbreviations.set(initials, matches);
    }
    parts.push(name.compact);
    size += name.compact.length + 1;
    if (name !== translation) {
      parts.push(translation.compact);
      size += translation.compact.length + 1;
    }
    ends[row++] = size;
  });
  const text = parts.join("\n");
  return (needle, prefixOnly, initials) => {
    if (initials) {
      return abbreviations.get(needle) ?? [];
    }
    const target = prefixOnly ? "\n" + needle : needle;
    const matches: TagEntry[] = [];
    let position = text.indexOf(target);
    for (let i = 0; position >= 0 && i < ends.length; i++) {
      const end = ends[i];
      if (end === undefined || position >= end) {
        continue;
      }
      const entry = entries[i];
      if (entry) {
        matches.push(entry);
      }
      // 原名和译名都命中时只评分一次。
      position = text.indexOf(target, end);
    }
    return matches;
  };
}

function matchScore(
  value: ReturnType<typeof searchable>,
  needle: ReturnType<typeof searchable>,
  phrase: boolean,
): number {
  // 去掉空格后仍不包含输入时，原文也不可能匹配。跨词补全只接受完整词或原文前缀。
  if (phrase && value.compact !== needle.compact && !value.text.startsWith(needle.text)) {
    return Infinity;
  }
  const index = value.compact.indexOf(needle.compact);
  if (index < 0) {
    return Infinity;
  }
  if (value.compact === needle.compact) {
    return value.text === needle.text ? 0 : 1;
  }
  const length = Math.min(value.text.length, 99);
  if (index === 0) {
    return (value.text.startsWith(needle.text) ? 100 : 200) + length;
  }
  return (value.text.includes(needle.text) ? 300 : 400) + length;
}

function rankTags(
  candidates: readonly TagEntry[],
  { namespace, phrase, replace }: TagCompletionContext,
  term: ReturnType<typeof searchable>,
  frequencies?: ReadonlyMap<string, number>,
) {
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
  for (const entry of candidates) {
    if (namespace && entry.namespace !== namespace) {
      continue;
    }
    const original = matchScore(entry.name, term, phrase);
    const score =
      entry.name === entry.translation ? original : Math.min(original, matchScore(entry.translation, term, phrase));
    if (!Number.isFinite(score)) {
      continue;
    }
    // 精确、前缀和包含等匹配方式优先。同类匹配再按频次和文本长度排列。
    const tier = score < 100 ? score : Math.floor(score / 100) + 1;
    const frequency = frequencies?.get(entry.key) ?? 0;
    const rank = best.findIndex(
      (result) => (tier - result.tier || result.frequency - frequency || score - result.score) < 0,
    );
    if (rank < 0 && best.length === limit) {
      continue;
    }
    const option = replace(entry.key, entry.label);
    if (!option) {
      continue;
    }
    best.splice(rank < 0 ? best.length : rank, 0, { option, score, tier, frequency });
    if (best.length > limit) {
      best.pop();
    }
  }
  return best.map(({ option, tier }) => ({ ...option, tier }));
}

/**
 * 在词库中查找匹配项并生成可以直接填回搜索框的建议。
 *
 * @param entries 用于查找建议的词库或其索引。
 * @param contexts 按输入片段计算出的补全上下文。
 * @param frequencies 用于对同类匹配排序的标签频次。
 * @return 排序且去重后可以填写到搜索框的候选。
 */
export function completeTagEntries(
  entries: readonly TagEntry[] | TagIndex,
  contexts: readonly TagCompletionContext[],
  frequencies?: ReadonlyMap<string, number>,
): TagCompletion[] {
  for (const context of contexts) {
    const term = searchable(context.needle);
    if (!term.text) {
      continue;
    }
    // 短词可能命中数万条记录。前缀已经填满候选时，包含匹配无法排进前八。
    if (typeof entries === "function" && !context.phrase && term.compact.length <= 2) {
      const prefix = rankTags(entries(term.compact, true), context, term, frequencies);
      if (prefix.length === limit) {
        return prefix;
      }
    }
    const candidates = typeof entries === "function" ? entries(term.compact, context.phrase) : entries;
    const options = rankTags(candidates, context, term, frequencies);
    if (options.length) {
      return options;
    }
    if (typeof entries === "function" && !context.phrase && /^[a-z]{2,}$/.test(term.text)) {
      const initials = entries(term.text, false, true);
      const matching = initials.filter((entry) => !context.namespace || entry.namespace === context.namespace);
      matching.sort((a, b) => (frequencies?.get(b.key) ?? 0) - (frequencies?.get(a.key) ?? 0));
      const suggestions = matching.flatMap((entry) => context.replace(entry.key, entry.label) ?? []).slice(0, limit);
      if (suggestions.length) {
        return suggestions;
      }
    }
  }
  return [];
}
