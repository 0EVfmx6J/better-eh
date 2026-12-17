import { t } from "./messages.ts";
import type { TagDirectory } from "./types/tag-completion";

/**
 * 按顺序尝试词库来源，并复用同一次进行中的加载。
 *
 * @param sources 按尝试顺序排列的词库地址。
 * @param parse 把词库响应转换成可翻译和补全的词库对象。
 * @return 按需启动或复用词库加载的异步函数。
 */
export function createTagDirectoryLoader(
  sources: readonly string[],
  parse: (response: Response) => Promise<TagDirectory>,
) {
  let directory: Promise<TagDirectory> | undefined;

  async function download(): Promise<TagDirectory> {
    for (const source of sources) {
      const request = new AbortController();
      const timeout = setTimeout(() => request.abort(), 8_000);
      try {
        const response = await fetch(source, {
          credentials: "omit",
          referrerPolicy: "no-referrer",
          cache: "force-cache",
          signal: request.signal,
        });
        if (response.ok) {
          return await parse(response);
        }
      } catch {
        // 当前站点或词库不可用时，继续尝试下一个镜像。
      } finally {
        clearTimeout(timeout);
      }
    }
    throw new Error(t("site.dictionary.loadError"));
  }

  return () => {
    directory ??= download().catch((error: unknown) => {
      directory = undefined;
      throw error;
    });
    return directory;
  };
}

/**
 * 分批处理词库，让浏览器在构建索引期间有机会处理键盘输入和绘制。
 *
 * @param rows 逐项读取的词条或频次记录。
 * @param visit 处理单条记录的方法。
 * @return 所有记录处理完后完成的任务。
 */
export async function processTagRows<T>(rows: Iterable<T>, visit: (row: T) => void): Promise<void> {
  let start = performance.now();
  let count = 0;
  for (const row of rows) {
    visit(row);
    if (++count % 256 === 0 && performance.now() - start >= 5) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      start = performance.now();
    }
  }
}
