import {
  completeTagEntries,
  createTagDirectoryLoader,
  createTagIndex,
  processTagRows,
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

async function makeDirectory(raw: unknown): Promise<TagDirectory> {
  if (!record(raw) || !Array.isArray(raw.data)) {
    throw new Error("标签词库格式有误。");
  }

  const entries: ReturnType<typeof tagSearchEntry>[] = [];
  const translations = new Map<string, ReturnType<typeof tagSearchEntry>>();
  for (const group of raw.data as unknown[]) {
    if (!record(group) || typeof group.namespace !== "string" || !record(group.data)) {
      continue;
    }
    const namespace = group.namespace;
    if (!namespaces.has(namespace)) {
      continue;
    }
    const data = group.data;
    await processTagRows(Object.keys(data), (term) => {
      const item = data[term];
      if (!record(item) || typeof item.name !== "string" || /["$\\\r\n]/.test(term)) {
        return;
      }
      const label = item.name.trim();
      if (label) {
        const entry = tagSearchEntry(namespace, namespace + ":" + term, term, label);
        entries.push(entry);
        translations.set(normalize(entry.key), entry);
      }
    });
  }
  if (!entries.length) {
    throw new Error("标签词库为空。");
  }
  const index = await createTagIndex(entries);

  function translate(key: string) {
    const value = normalize(key);
    const colon = value.indexOf(":");
    if (colon < 0) {
      return undefined;
    }
    const namespace = value.slice(0, colon).trim();
    return translations.get((namespaceAliases.get(namespace) ?? namespace) + ":" + value.slice(colon + 1).trim())
      ?.label;
  }

  function complete(query: string, caret: number, frequencies?: ReadonlyMap<string, number>) {
    const contexts = searchCompletionRanges(query, caret).flatMap(
      (range) => completionContext(query, caret, range) ?? [],
    );
    return completeTagEntries(index, contexts, frequencies);
  }

  let prepared: Promise<TagDirectory | undefined> | undefined;
  return {
    translate,
    complete,
    prepareCompletion() {
      prepared ??= loadEhTagCounts()
        .then(async (csv) => {
          const frequencies = csv && (await readFrequencies(csv, translations));
          if (frequencies && frequencies.size) {
            return { translate, complete: (query: string, caret: number) => complete(query, caret, frequencies) };
          }
        })
        .catch(() => undefined);
      return prepared;
    },
  };
}

async function readFrequencies(csv: string, entries: ReadonlyMap<string, ReturnType<typeof tagSearchEntry>>) {
  const counts = new Map<string, number>();
  if (!/^tag_name,len\r?\n/.test(csv)) {
    return counts;
  }
  // 复用翻译索引，逐行读取，避免一次创建十几万行字符串和第二份全量索引。
  await processTagRows(csv.matchAll(/^([^,\r\n]+),([^\r\n]*)/gm), ([, name, value]) => {
    if (!name) {
      return;
    }
    const key = entries.get(normalize(name))?.key;
    const count = Number(value);
    if (key && Number.isSafeInteger(count) && count > (counts.get(key) ?? 0)) {
      counts.set(key, count);
    }
  });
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
