import { onScopeDispose, shallowReactive, watch } from "vue";
import type { Thumbnail } from "@better-eh/core";
import type { useNavigation } from "./useNavigation";

interface PreviewRequest {
  /**
   * 阅读队列中的章节。
   */
  chapter: number;
  /**
   * 所需的逻辑页码。
   */
  index: number;
  /**
   * 批次返回后，由各入口决定是否继续加载或显示重试。
   */
  done?: (success: boolean) => void;
}

/**
 * 正文、进度条和导航条在一次阅读会话中共享缩略图和在途请求。
 *
 * @param navigation 阅读会话版本和缩略图读取方法。
 * @return 按章节和页码查询预览、登记与取消加载的方法。
 */
export function useReaderPreviews(
  navigation: Pick<ReturnType<typeof useNavigation>, "readerRevision" | "loadReaderThumbnails">,
) {
  const { readerRevision, loadReaderThumbnails } = navigation;
  const previews = shallowReactive(new Map<number, Map<number, Thumbnail | undefined>>());
  const pending = new Set<PreviewRequest>();
  let active:
    | {
        /**
         * 同章的其他订阅仍可能命中当前批次。
         */
        chapter: number;
        /**
         * 最后一个订阅离开时终止读取。
         */
        controller: AbortController;
      }
    | undefined;

  function clear() {
    active?.controller.abort();
    active = undefined;
    pending.clear();
    previews.clear();
  }
  watch(readerRevision, clear, { flush: "sync" });
  onScopeDispose(clear);

  async function loadNext() {
    const next = pending.values().next().value;
    if (active || !next) {
      return;
    }
    const { chapter, index } = next;
    const controller = new AbortController();
    active = { chapter, controller };
    const items = await loadReaderThumbnails(chapter, index, controller.signal).catch(() => undefined);
    if (active?.controller !== controller) {
      return;
    }
    const batch = new Map(previews.get(chapter));
    if (items) {
      // 成功返回但缺图的页也记录下来，防止反复请求同一批。
      batch.set(index, undefined);
      for (const item of items) {
        batch.set(item.index, item.image ? item : undefined);
      }
      previews.set(chapter, batch);
    }
    // 失败时结束本章等待，避免每张正文图都触发一次重试。
    for (const request of pending) {
      if (request.chapter === chapter && (!items || batch.has(request.index))) {
        pending.delete(request);
        request.done?.(Boolean(items));
      }
    }
    active = undefined;
    void loadNext();
  }

  function request(chapter: number, index: number, done?: PreviewRequest["done"]) {
    if (previews.get(chapter)?.has(index)) {
      return;
    }
    const entry = { chapter, index, done };
    pending.add(entry);
    void loadNext();
    return () => {
      if (
        pending.delete(entry) &&
        active?.chapter === chapter &&
        ![...pending].some((item) => item.chapter === chapter)
      ) {
        active.controller.abort();
        active = undefined;
        void loadNext();
      }
    };
  }

  return { previews, request, readerRevision };
}
