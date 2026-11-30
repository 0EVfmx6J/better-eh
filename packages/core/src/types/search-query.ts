/**
 * 键入标签时可替换的一段搜索文本。
 */
export interface SearchCompletionRange {
  /**
   * 要替换的文本范围的起始位置，包含该字符。
   */
  start: number;
  /**
   * 要替换的文本范围的结束索引，不包含该位置。
   */
  end: number;
  /**
   * 输入中已经出现的搜索词，用于过滤重复建议。
   */
  existing: ReadonlySet<string>;
  /**
   * 这次候选补全是否跨过空白、包含多个词。
   */
  phrase: boolean;
}
