import type { GalleryImageLoader } from "@better-eh/core";

interface PendingImage {
  /**
   * 还在等待这张图片的组件数。
   */
  readers: number;
  /**
   * 控制共享图片请求的取消信号。
   */
  controller: AbortController;
  /**
   * 共享的读取结果。
   */
  result: ReturnType<GalleryImageLoader>;
}

/**
 * 让同时使用同一张封面或缩略图拼图的组件共用读写请求。
 *
 * @param load 查询缓存与回源的图片加载方法。
 * @return 支持合并并发请求的图片加载方法。
 */
export function shareGalleryImageLoads(load: GalleryImageLoader): GalleryImageLoader {
  const pending = new Map<string, PendingImage>();

  return async (url, signal, galleryPageHref) => {
    signal.throwIfAborted();
    const key = JSON.stringify([url, galleryPageHref]);
    let entry = pending.get(key);
    if (!entry) {
      const controller = new AbortController();
      const result = load(url, controller.signal, galleryPageHref).finally(() => {
        if (pending.get(key)?.controller === controller) {
          pending.delete(key);
        }
      });
      entry = { readers: 0, controller, result };
      pending.set(key, entry);
    }

    const request = entry;
    request.readers++;
    const detach = () => {
      if (--request.readers === 0 && pending.get(key) === request) {
        pending.delete(key);
        request.controller.abort();
      }
    };
    signal.addEventListener("abort", detach, { once: true });
    try {
      const result = await request.result;
      return signal.aborted ? undefined : result;
    } finally {
      signal.removeEventListener("abort", detach);
      if (!signal.aborted) {
        detach();
      }
    }
  };
}
