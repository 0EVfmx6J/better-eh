import type { SearchCompletionRange } from "./types/search-query";

/**
 * 把搜索语句拆成独立的词或带引号的词组。
 *
 * @param query 用户输入的完整查询或待构建的搜索词。
 * @return 按输入顺序排列、带原始起止位置的搜索词。
 */
export function searchTokens(query: string) {
  return Array.from(query.matchAll(/(?:[^\s"]+|"[^"]*(?:"|$))+/g), (match) => ({
    text: match[0],
    start: match.index,
    end: match.index + match[0].length,
  }));
}

/**
 * 找出光标前可以补全的短语和当前词，同时保留它们前面的搜索条件。
 *
 * @param query 用户输入的完整查询或待构建的搜索词。
 * @param caret 输入框当前光标的字符位置。
 * @return 按尝试顺序排列的可替换输入范围。
 */
export function searchCompletionRanges(query: string, caret: number): SearchCompletionRange[] {
  const tokens = searchTokens(query);
  const index = tokens.findIndex(({ start, end }) => caret > start && caret <= end);
  const current = tokens[index];
  if (!current) {
    return [];
  }

  // 尝试补全光标前的短语，保留前面已经完成或加过引号的搜索词。
  const candidates = [current];
  let next = current;
  for (const previous of tokens.slice(Math.max(0, index - 4), index).reverse()) {
    if (/^[-~]|\s|:|"/.test(next.text)) {
      break;
    }
    if (/["$]/.test(previous.text) || /^(?:AND|OR|NOT)$/.test(previous.text)) {
      break;
    }
    candidates.unshift(previous);
    next = previous;
  }

  return candidates.map(({ start }, offset) => ({
    start,
    end: current.end,
    phrase: start !== current.start,
    existing: new Set(
      [...tokens.slice(0, index + 1 - candidates.length + offset), ...tokens.slice(index + 1)].map(({ text }) =>
        text.toLowerCase(),
      ),
    ),
  }));
}
