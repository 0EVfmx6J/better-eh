/**
 * 只保存可重建的紧凑词库，浏览器禁用持久化时直接使用内存版本。
 */
function snapshot(revision: string, content?: string) {
  return new Promise<string | undefined>((resolve) => {
    const request = indexedDB.open("better-eh-tags", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("dictionary");
    request.onerror = request.onblocked = () => resolve(undefined);
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction("dictionary", content ? "readwrite" : "readonly");
        const store = tx.objectStore("dictionary");
        if (content) {
          store.clear();
          store.put(content, revision);
        }
        const result = content ? undefined : store.get(revision);
        tx.oncomplete = () => resolve(typeof result?.result === "string" ? result.result : undefined);
        tx.onabort = () => resolve(undefined);
      } catch {
        resolve(undefined);
      } finally {
        db.close();
      }
    };
  }).catch(() => undefined);
}

/**
 * 恢复已匹配中文翻译的词库快照。
 *
 * @param revision 上游数据版本。
 * @return 当前版本的有效词条与上次频次更新时间。
 */
export async function readTagSnapshot(revision: string) {
  const value = await snapshot(revision);
  if (!value) {
    return;
  }
  try {
    const data: unknown = JSON.parse(value);
    if (Array.isArray(data) && typeof data[0] === "number" && Array.isArray(data[1]) && data[1].length) {
      return { time: data[0], rows: data[1] as unknown[] };
    }
  } catch {
    return;
  }
}

/**
 * 为下一次打开保存词条，失败时仍可使用内存词库。
 *
 * @param revision 上游数据版本。
 * @param time 最近一次成功读取频次的时间。
 * @param rows 词条及热度。
 * @return 写入完成的任务。
 */
export function saveTagSnapshot(revision: string, time: number, rows: readonly unknown[]) {
  return snapshot(revision, JSON.stringify([time, rows]));
}
