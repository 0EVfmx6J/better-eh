import { onScopeDispose, shallowReactive } from "vue";
import type { Thumbnail } from "@better-eh/core";

/**
 * 阅读页和进度条按章节复用一批缩略图，各自决定何时请求和失败后何时重试。
 *
 * @param read 按章节和页码读取该页所在的详情批次。
 * @return 分章节的预览、单次加载和取消操作。
 */
export function useThumbnailBatch(read: (chapter: number, index: number, signal: AbortSignal) => Promise<Thumbnail[]>) {
  const previews = shallowReactive(new Map<number, Map<number, Thumbnail | undefined>>());
  let request: AbortController | undefined;

  function cancel() {
    request?.abort();
    request = undefined;
  }
  onScopeDispose(cancel);

  async function load(chapter: number, index: number, done: (success: boolean) => void) {
    if (request || previews.get(chapter)?.has(index)) {
      return;
    }
    const controller = new AbortController();
    request = controller;
    let success = false;
    try {
      const items = await read(chapter, index, controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      const batch = new Map(previews.get(chapter));
      // 成功取回的批次可能没有该页的图片，避免反复发起同一请求。
      batch.set(index, undefined);
      for (const item of items) {
        if (item.image) {
          batch.set(item.index, item);
        }
      }
      previews.set(chapter, batch);
      success = true;
    } catch {
      // 交由调用方按当前章节或拖动位置处理失败。
    } finally {
      if (controller === request) {
        request = undefined;
        done(success);
      }
    }
  }

  return { previews, load, cancel };
}
