import type { ReaderImageLoader } from "@better-eh/core";
import { createRequestQueue } from "../request-queue";

interface Subscriber {
  /**
   * 在图片即将回源时开始显示低分辨率预览。
   */
  preview?: () => void;
  /**
   * 当前页优先于预读和后台缓存任务。
   */
  priority: () => number;
}

/**
 * 合并同一正文图的在途请求，取消最后一个订阅时才释放下载。
 *
 * @param load 从内存、磁盘、同步端或原站取图。
 * @return 供阅读视图和整本缓存共享的读取方法。
 */
export function shareReaderImages(load: ReaderImageLoader): ReaderImageLoader {
  const enqueue = createRequestQueue(4);
  const pending = new Map<string, ReturnType<typeof start>>();
  function start(key: string, frame: Parameters<ReaderImageLoader>[0]) {
    const readers = new Set<Subscriber>();
    const controller = new AbortController();
    let downloading = false;
    function origin() {
      downloading = true;
      for (const reader of readers) {
        reader.preview?.();
      }
    }
    const priority = () => Math.min(...Array.from(readers, (reader) => reader.priority()));
    const result = enqueue(() => load(frame, controller.signal, origin), priority, controller.signal).finally(() => {
      if (pending.get(key)?.controller === controller) {
        pending.delete(key);
      }
    });
    return { readers, controller, result, downloading: () => downloading };
  }
  return async (frame, signal, preview, priority = () => 0) => {
    signal.throwIfAborted();
    const key = JSON.stringify([frame.href, frame.image, Boolean(frame.recovering)]);
    const task = pending.get(key) ?? start(key, frame);
    pending.set(key, task);
    const reader = { preview, priority };
    task.readers.add(reader);
    if (task.downloading()) {
      preview?.();
    }
    function detach() {
      task.readers.delete(reader);
      if (!task.readers.size && pending.get(key) === task) {
        pending.delete(key);
        task.controller.abort();
      }
    }
    return new Promise((resolve, reject) => {
      function cancel() {
        detach();
        reject(signal.reason);
      }
      signal.addEventListener("abort", cancel, { once: true });
      task.result.then(resolve, reject).finally(() => {
        signal.removeEventListener("abort", cancel);
        detach();
      });
    });
  };
}
