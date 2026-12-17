import {
  completeTagEntries,
  createTagDirectoryLoader,
  createTagIndex,
  processTagRows,
  tagSearchEntry,
  type TagDirectory,
} from "@better-eh/core";
import { t } from "@better-eh/core/messages";
import { containsHan, tagCompletionContexts } from "./tag-completion";
import { tagNamespaces } from "./urls";

const dictionaryPath = "@l2studio/nhentai-tags@0.3.5/dist/index.js";
const dictionarySources = ["https://cdn.jsdelivr.net/npm/" + dictionaryPath, "https://unpkg.com/" + dictionaryPath];

async function makeDirectory(source: string): Promise<TagDirectory> {
  const labels = new Map<string, string>();
  const entries: ReturnType<typeof tagSearchEntry>[] = [];
  // 固定版本的词库以对象字面量发布，只读取各行数据，不执行下载的脚本。
  const groups = new Map(
    Array.from(source.matchAll(/^    (\w+): \{\r?\n([\s\S]*?)^    \},?$/gm), (match) => [match[1], match[2]]),
  );
  for (const [group, type] of tagNamespaces) {
    const rows = groups.get(group);
    if (!rows) {
      throw new Error(t("site.dictionary.format"));
    }
    const records = rows.matchAll(
      /^        (?:'((?:\\.|[^'\\])*)'|([\w$]+)): \{ id: \d+, text: '((?:\\.|[^'\\])*)' \},?$/gm,
    );
    await processTagRows(records, ([, quoted, bare, text]) => {
      const name = (bare ?? quoted)?.replace(/\\'/g, "'");
      const label = text
        ?.replace(/\\'/g, "'")
        .trim()
        .replace(/[\t\r\n]+/g, " ");
      if (!name || /["\\\t\r\n]/.test(name)) {
        return;
      }
      const key = type + ":" + name;
      const translated =
        label && containsHan.test(label) && label.toLowerCase() !== name.toLowerCase() ? label : undefined;
      if (translated) {
        labels.set(key.toLowerCase(), translated);
      }
      entries.push(tagSearchEntry(type, key, name, translated ?? name));
    });
  }
  if (!entries.length) {
    throw new Error(t("site.dictionary.empty"));
  }
  const index = await createTagIndex(entries);
  return {
    translate: (key) => labels.get(key.trim().toLowerCase()),
    complete(query, caret) {
      const contexts = tagCompletionContexts(query, caret).filter(
        ({ needle }) => needle.length >= 2 || containsHan.test(needle),
      );
      return completeTagEntries(index, contexts);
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
  makeDirectory(await response.text()),
);
