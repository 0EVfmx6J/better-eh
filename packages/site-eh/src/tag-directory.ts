import {
  completeTagEntries,
  createTagDirectoryLoader,
  searchCompletionRanges,
  tagSearchEntry,
  type SearchCompletionRange,
  type TagCompletionContext,
  type TagDirectory,
} from "@better-eh/core";
import { loadEhTagCounts } from "./load-eh-tag-counts";

// EH 中文标签译名来自 EhTagTranslation Database v7.30120.1，协议为 CC BY-NC-SA 3.0 CN。
const dictionaryPath = "EhTagTranslation/Database";
const dictionaryRevision = "932608f817bcbe709a56248d2b7fd954b898b009";
const dictionarySources = [
  "https://raw.githubusercontent.com/" + dictionaryPath + "/" + dictionaryRevision + "/db.text.json",
  "https://cdn.jsdelivr.net/gh/" + dictionaryPath + "@" + dictionaryRevision + "/db.text.json",
];
const namespaceAliases = new Map([
  ["a", "artist"],
  ["c", "character"],
  ["cos", "cosplayer"],
  ["f", "female"],
  ["g", "group"],
  ["l", "language"],
  ["loc", "location"],
  ["m", "male"],
  ["o", "other"],
  ["p", "parody"],
  ["r", "reclass"],
  ["x", "mixed"],
]);

const namespaces = new Set(namespaceAliases.values());

function normalize(text: string): string {
  return text.normalize("NFKC").trim().toLowerCase();
}

/**
 * 将 EH 标签转成不会匹配到其他标签的精确搜索条件。
 *
 * @param key 用于识别标签的规范键或提取条目去重键的函数。
 * @return 可放进 EH 搜索框的精确标签条件。
 */
export function exactTagTerm(key: string): string {
  const colon = key.indexOf(":");
  const prefix = colon < 0 ? "" : key.slice(0, colon + 1);
  const tag = key.slice(colon + 1);
  return `${prefix}"${tag}$"`;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function makeDirectory(raw: unknown): TagDirectory {
  if (!record(raw) || !Array.isArray(raw.data)) {
    throw new Error("标签词库格式有误。");
  }

  const entries: ReturnType<typeof tagSearchEntry>[] = [];
  const translations = new Map<string, string>();
  for (const group of raw.data as unknown[]) {
    if (!record(group) || typeof group.namespace !== "string" || !record(group.data)) {
      continue;
    }
    const namespace = group.namespace;
    if (!namespaces.has(namespace)) {
      continue;
    }
    for (const [term, item] of Object.entries(group.data)) {
      if (!record(item) || typeof item.name !== "string" || /["$\\\r\n]/.test(term)) {
        continue;
      }
      const key = namespace + ":" + term;
      const label = item.name.trim();
      if (!label) {
        continue;
      }
      entries.push(tagSearchEntry(namespace, key, term, label));
      translations.set(normalize(key), label);
    }
  }
  if (!entries.length) {
    throw new Error("标签词库为空。");
  }

  function translate(key: string) {
    const value = normalize(key);
    const colon = value.indexOf(":");
    if (colon < 0) {
      return undefined;
    }
    const namespace = value.slice(0, colon).trim();
    return translations.get((namespaceAliases.get(namespace) ?? namespace) + ":" + value.slice(colon + 1).trim());
  }

  function complete(query: string, caret: number, frequencies?: ReadonlyMap<string, number>) {
    const contexts = searchCompletionRanges(query, caret).flatMap(
      (range) => completionContext(query, caret, range) ?? [],
    );
    return completeTagEntries(entries, contexts, frequencies);
  }

  let prepared: Promise<TagDirectory | undefined> | undefined;
  return {
    translate,
    complete,
    prepareCompletion() {
      prepared ??= loadEhTagCounts()
        .then((csv) => {
          const frequencies = csv && readFrequencies(csv, entries);
          if (frequencies && frequencies.size) {
            return { translate, complete: (query: string, caret: number) => complete(query, caret, frequencies) };
          }
        })
        .catch(() => undefined);
      return prepared;
    },
  };
}

function readFrequencies(csv: string, entries: readonly ReturnType<typeof tagSearchEntry>[]) {
  const [header, ...rows] = csv.split(/\r?\n/);
  const counts = new Map<string, number>();
  if (header !== "tag_name,len") {
    return counts;
  }
  const keys = new Map(entries.map(({ key }) => [normalize(key), key]));
  for (const row of rows) {
    const comma = row.indexOf(",");
    if (comma <= 0) {
      continue;
    }
    const key = keys.get(normalize(row.slice(0, comma)));
    const count = Number(row.slice(comma + 1));
    if (key && Number.isSafeInteger(count) && count > (counts.get(key) ?? 0)) {
      counts.set(key, count);
    }
  }
  return counts;
}

function completionContext(
  query: string,
  caret: number,
  { start, end, existing, phrase }: SearchCompletionRange,
): TagCompletionContext | undefined {
  let input = normalize(query.slice(start, caret));
  const modifier = input.match(/^[-~]/)?.[0] ?? "";
  input = input.slice(modifier.length);
  const qualifier = input.startsWith("weak:") ? "weak:" : "";
  input = input.slice(qualifier.length);

  const colon = input.indexOf(":");
  const prefix = colon < 0 ? "" : input.slice(0, colon);
  const namespace = namespaceAliases.get(prefix) ?? prefix;
  if (namespace && namespace !== "tag" && !namespaces.has(namespace)) {
    return undefined;
  }
  const needle = input
    .slice(colon + 1)
    .replace(/^"|"$/g, "")
    .trim();
  if (!needle || /["$]/.test(needle)) {
    return undefined;
  }

  const suffix = query.slice(end) || " ";
  return {
    namespace: namespace && namespace !== "tag" ? namespace : undefined,
    needle,
    phrase,
    replace(key, label) {
      const value = modifier + qualifier + exactTagTerm(key);
      if (existing.has(value.toLowerCase())) {
        return undefined;
      }
      return { key, label, query: query.slice(0, start) + value + suffix, caret: start + value.length + 1 };
    },
  };
}

/**
 * 按需加载站点的标签翻译词库。
 *
 * @return 加载完成后的标签翻译与补全词库。
 * @throws 所有词库来源都无法加载或解析时抛出。
 */
export const loadTagDirectory = createTagDirectoryLoader(dictionarySources, async (response) =>
  makeDirectory(await response.json()),
);
