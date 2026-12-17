import { searchCompletionRanges, type CompleteTags, type TagCompletionContext } from "@better-eh/core";
import { t } from "@better-eh/core/messages";
import { tagNamespaces } from "./urls";

const tagTypes = new Map<string, string>(
  tagNamespaces.flatMap(
    ([plural, type]) =>
      [
        [plural, type],
        [type, type],
      ] as const,
  ),
);
const namespaces = new Set<string>(tagNamespaces.map(([, type]) => type));
const cache = new Map<
  string,
  {
    /**
     * 用于查词或标记这条记录的稳定键。
     */
    key: string;
    /**
     * 显示给用户的文字。
     */
    label: string;
  }[]
>();
const limit = 10;
/**
 * 识别输入里是否含汉字，以便选择本地翻译词库。
 */
export const containsHan = /\p{Script=Han}/u;

interface RemoteTag {
  /**
   * 用于查词或标记这条记录的稳定键。
   */
  key: string;
  /**
   * 显示给用户的文字。
   */
  label: string;
}

async function findTags(query: string, type: string | undefined, signal: AbortSignal) {
  const cacheKey = `${type ?? ""}:${query}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const response = await fetch("/api/v2/tags/search", {
    method: "POST",
    credentials: "same-origin",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ type, query, limit }),
    signal,
  });
  if (!response.ok) {
    throw new Error(t("site.dictionary.suggestError"));
  }
  const result: unknown = await response.json();
  if (!Array.isArray(result)) {
    throw new Error(t("site.dictionary.invalidSuggestion"));
  }

  const rows: unknown[] = result;
  const tags = new Map<string, RemoteTag>();
  for (const row of rows.slice(0, limit)) {
    if (
      !row ||
      typeof row !== "object" ||
      !("type" in row) ||
      typeof row.type !== "string" ||
      !namespaces.has(row.type) ||
      (type && row.type !== type) ||
      !("name" in row) ||
      typeof row.name !== "string"
    ) {
      continue;
    }
    const label = row.name.trim();
    if (!label || /["\\\r\n]/.test(label)) {
      continue;
    }
    const key = `${row.type}:${label}`;
    tags.set(key.toLowerCase(), { key, label });
  }
  const matches = [...tags.values()];
  cache.set(cacheKey, matches);
  const oldest = cache.keys().next().value;
  if (cache.size > 64 && oldest) {
    cache.delete(oldest);
  }
  return matches;
}

/**
 * 根据 nHentai 查找语法确定光标附近可补全的标签和命名空间。
 *
 * @param query 用户输入的完整查询或待构建的搜索词。
 * @param caret 输入框当前光标的字符位置。
 * @return 当前光标附近可以替换的搜索上下文。
 */
export function tagCompletionContexts(query: string, caret: number): TagCompletionContext[] {
  return searchCompletionRanges(query, caret).flatMap(({ start, end, existing, phrase }) => {
    const input = query.slice(start, caret).normalize("NFKC").toLowerCase();
    const sign = input.startsWith("-") ? "-" : "";
    const value = input.slice(sign.length);
    const colon = value.indexOf(":");
    const namespace = colon === -1 ? undefined : tagTypes.get(value.slice(0, colon));
    if (colon !== -1 && !namespace) {
      return [];
    }
    const needle = value
      .slice(colon + 1)
      .replace(/^"/, "")
      .trim();
    if (!needle || /"/.test(needle)) {
      return [];
    }

    const prefix = query.slice(0, start);
    const suffix = query.slice(end) || " ";
    return [
      {
        namespace,
        needle,
        phrase,
        replace(key, label) {
          const colon = key.indexOf(":");
          const replacement = `${sign}${key.slice(0, colon + 1)}"${key.slice(colon + 1)}"`;
          if (existing.has(replacement.toLowerCase())) {
            return undefined;
          }
          return { key, label, query: prefix + replacement + suffix, caret: start + replacement.length + 1 };
        },
      },
    ];
  });
}

/**
 * 从 nHentai 查询标签候选，并在输入改变时取消旧请求。
 *
 * @param query 用户输入的完整查询或待构建的搜索词。
 * @param caret 输入框当前光标的字符位置。
 * @param signal 取消已过时请求使用的信号。
 * @return 可直接填回搜索框的标签补全结果。
 * @throws 站点查询、响应解析失败，或输入变化取消请求时抛出。
 */
export const completeTags: CompleteTags = async (query, caret, signal) => {
  const contexts = tagCompletionContexts(query, caret);
  // 先尝试完整短语，再尝试当前词，限制每轮输入发出的请求。
  const candidates = contexts.length > 1 ? [contexts[0], contexts.at(-1)] : contexts;
  for (const context of candidates) {
    if (!context || (context.needle.length < 2 && !containsHan.test(context.needle))) {
      continue;
    }
    const matches = await findTags(context.needle, context.namespace, signal);
    const options = matches.flatMap(({ key, label }) => context.replace(key, label) ?? []);
    if (options.length) {
      return options;
    }
  }
  return [];
};
