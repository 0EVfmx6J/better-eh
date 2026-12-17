/**
 * 一条标签建议，以及选择它以后要填入的搜索文本。
 */
export interface TagCompletion {
  /**
   * 同级匹配时才使用个人偏好。
   */
  tier?: number;
  /**
   * 用于查词或标记这条记录的稳定键。
   */
  key: string;
  /**
   * 显示给用户的文字。
   */
  label: string;
  /**
   * 选中建议后完整填回搜索框的文本。
   */
  query: string;
  /**
   * 采用与浏览器输入框相同的字符串索引记录光标位置。
   */
  caret: number;
}

/**
 * 按当前输入和光标位置异步获取候选标签。
 *
 * @param query 搜索框里的完整文本。
 * @param caret 光标所在的字符位置。
 * @param signal 输入改变时用于取消旧请求的信号。
 * @return 可以直接填入输入框的候选项。
 * @throws 站点查询失败、响应格式错误或请求被取消时抛出。
 */
export type CompleteTags = (query: string, caret: number, signal: AbortSignal) => Promise<TagCompletion[]>;

/**
 * 本地标签词库提供的翻译和搜索接口。
 */
export interface TagDirectory {
  /**
   * 取标签在中文词库中的译名，找不到时返回空值。
   *
   * @param key 可在词库查找的标签键。
   * @return 找到的中文译名，未收录时返回空值。
   */
  translate: (key: string) => string | undefined;
  /**
   * 用当前文本在本地词库中生成候选标签。
   *
   * @param query 搜索框里的完整输入。
   * @param caret 当前光标位置。
   * @return 可以替换当前输入位置的标签建议。
   */
  complete: (query: string, caret: number) => TagCompletion[];
  /**
   * 在进入搜索时加载可选的排序数据。
   *
   * @return 带有排序数据的词库，数据不可用时返回空值。
   */
  prepareCompletion?: () => Promise<TagDirectory | undefined>;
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
