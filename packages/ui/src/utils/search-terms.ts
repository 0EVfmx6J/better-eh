import { searchTokens } from "@better-eh/core";

/**
 * 忽略正负号比较同一个条件，保留原始引号和精确匹配符。
 *
 * @param term 完整条件。
 * @return 用于判断冲突的条件键。
 */
export function termKey(term: string) {
  return term.replace(/^[-~]/, "").normalize("NFKC").toLowerCase();
}

/**
 * 合并条件，冲突时在原位置替换。再次点击已选组会移除组内词。
 *
 * @param current 已选择的条件。
 * @param query 新增的表达式。
 * @param toggle 已应用时是否移除。
 * @return 新的有序条件列表。
 */
export function mergeTerms(current: string[], query: string, toggle = false) {
  const terms = searchTokens(query).map((item) => item.text);
  const remove = toggle && terms.every((term) => current.includes(term));
  const result = [...current];
  for (const term of terms) {
    const index = result.findIndex((value) => termKey(value) === termKey(term));
    if (remove) {
      if (index >= 0) {
        result.splice(index, 1);
      }
    } else if (index < 0 || (!term.includes(":") && !toggle && !/^[-~]/.test(term) && result[index] === term)) {
      result.push(term);
    } else {
      result[index] = term;
    }
  }
  return result;
}

/**
 * 列出该条件可以使用的搜索方式。
 *
 * @param term 带有原始修饰符的搜索条件。
 * @param optional 是否支持可选标签。
 * @return 可循环切换的状态。
 */
export function searchSigns(term: string, optional: boolean) {
  const uploader = /^[-~]?uploader:/i.test(term);
  const include = { sign: "", label: "包含", hint: uploader ? "只看该用户上传的画廊" : "只看带此标签的画廊" };
  const exclude = { sign: "-", label: "排除", hint: uploader ? "跳过该用户上传的画廊" : "跳过带此标签的画廊" };
  if (optional && !uploader) {
    return [include, exclude, { sign: "~", label: "可选", hint: "可选标签中至少匹配一个" }] as const;
  }
  return [include, exclude] as const;
}
