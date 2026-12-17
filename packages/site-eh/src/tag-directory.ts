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
import { t } from "@better-eh/core/messages";
import { loadEhTagCounts } from "./load-eh-tag-counts";
import { readTagSnapshot, saveTagSnapshot } from "./tag-snapshot";

/**
 * EH 中文标签译名来自 EhTagTranslation Database v7.30120.1，协议为 CC BY-NC-SA 3.0 CN。
 */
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

type Row = [string, string, string, number];
async function parseRows(raw: unknown) {
  if (!record(raw) || !Array.isArray(raw.data)) {
    throw new Error(t("site.dictionary.format"));
  }

  const rows: Row[] = [];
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
        rows.push([namespace, term, label, 0]);
      }
    });
  }
  return rows;
}

async function makeDirectory(rows: unknown[], time = 0): Promise<TagDirectory> {
  const entries: ReturnType<typeof tagSearchEntry>[] = [];
  const translations = new Map<string, ReturnType<typeof tagSearchEntry>>();
  const saved = new Map<string, number>();
  await processTagRows(rows, (row) => {
    if (!Array.isArray(row)) {
      return;
    }
    const [ns, term, label, count] = row as unknown[];
    if (
      typeof ns !== "string" ||
      !namespaces.has(ns) ||
      typeof term !== "string" ||
      !term ||
      /["$\\\r\n]/.test(term) ||
      typeof label !== "string" ||
      !label
    ) {
      return;
    }
    const entry = tagSearchEntry(ns, ns + ":" + term, term, label);
    entries.push(entry);
    translations.set(normalize(entry.key), entry);
    if (typeof count === "number" && Number.isSafeInteger(count) && count > 0) {
      saved.set(entry.key, count);
    }
  });
  if (!entries.length || entries.length !== rows.length) {
    throw new Error(t("site.dictionary.empty"));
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
    complete: (query, caret) => complete(query, caret, saved),
    prepareCompletion() {
      if (saved.size && Date.now() - time < 7 * 86400000) {
        return Promise.resolve(undefined);
      }
      prepared ??= loadEhTagCounts()
        .then(async (csv) => {
          const frequencies = csv && (await readFrequencies(csv, translations));
          if (frequencies && frequencies.size) {
            const compact: Row[] = [];
            await processTagRows(entries, (entry) => {
              compact.push([
                entry.namespace,
                entry.key.slice(entry.namespace.length + 1),
                entry.label,
                frequencies.get(entry.key) ?? 0,
              ]);
            });
            void saveTagSnapshot(dictionaryRevision, Date.now(), compact);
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
 * 初次打开时先提供基础查询，完整词库随后补全冷门词条。
 */
const common = [
  ["language", "chinese", "汉语"],
  ["language", "english", "英语"],
  ["language", "japanese", "日语"],
  ["language", "korean", "韩语"],
  ["language", "translated", "翻译"],
  ["language", "spanish", "西班牙语"],
  ["language", "french", "法语"],
  ["language", "german", "德语"],
  ["language", "russian", "俄语"],
  ["other", "full color", "全彩"],
  ["other", "story arc", "故事线"],
  ["other", "anthology", "选集"],
  ["other", "artbook", "画集"],
  ["other", "comic", "西方漫画"],
  ["other", "webtoon", "条漫"],
  ["other", "animated", "动图"],
] as const;
const commonEntries = common.map(([namespace, term, label]) =>
  tagSearchEntry(namespace, namespace + ":" + term, term, label),
);

/**
 * 提供初次加载期间可立即使用的基础联想。
 */
export const starterTags: TagDirectory = {
  translate: (key) => commonEntries.find((entry) => entry.key === key)?.label,
  complete(query, caret) {
    const contexts = searchCompletionRanges(query, caret).flatMap(
      (range) => completionContext(query, caret, range) ?? [],
    );
    return completeTagEntries(commonEntries, contexts);
  },
};

const download = createTagDirectoryLoader(dictionarySources, async (response) => {
  const rows = await parseRows(await response.json());
  const directory = await makeDirectory(rows);
  void saveTagSnapshot(dictionaryRevision, 0, rows);
  return directory;
});
let loading: Promise<TagDirectory> | undefined;
async function restore() {
  const cached = await readTagSnapshot(dictionaryRevision);
  if (cached) {
    try {
      return await makeDirectory(cached.rows, cached.time);
    } catch {
      /* 无效快照重新从上游构建。 */
    }
  }
  return download();
}

/**
 * 按需读取固定版本的中文标签，合并同页并发加载。
 *
 * @return 可查找和翻译的标签词库。
 * @throws 所有来源都不可用时抛出。
 */
export function loadTagDirectory() {
  loading ??= restore().catch((cause: unknown) => {
    loading = undefined;
    throw cause;
  });
  return loading;
}
