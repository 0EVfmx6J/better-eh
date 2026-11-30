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
    throw new Error("标签词库加载失败。");
  }

  return () => {
    directory ??= download().catch((error: unknown) => {
      directory = undefined;
      throw error;
    });
    return directory;
  };
}
