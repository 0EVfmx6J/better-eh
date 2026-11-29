import { useTimeoutFn } from "@vueuse/core";
import { onScopeDispose, shallowReactive, watch, type Ref } from "vue";
import type { ReaderFrame, Thumbnail } from "@better-eh/core";

interface PreviewFrame extends ReaderFrame {
  /**
   * 章节在当前阅读队列中的索引，从零开始。
   */
  chapter: number;
}

/**
 * 按进度条预览页码，加载并复用对应的画廊缩略图。
 *
 * @param frames 当前已加载的阅读帧，包含实际图片地址。
 * @param visible 当前是否显示进度预览或允许加载。
 * @param loadThumbnails 读取目标章节和页码附近缩略图的回调。
 * @return 预览缩略图及其缓存、加载状态。
 */
export function useReaderPreviews(
  frames: Readonly<Ref<readonly PreviewFrame[]>>,
  visible: Readonly<Ref<boolean>>,
  loadThumbnails: (chapter: number, index: number, signal: AbortSignal) => Promise<Thumbnail[]>,
) {
  const previews = shallowReactive(new Map<number, Map<number, Thumbnail>>());
  const loadedImages = shallowReactive(new Map<string, string>());
  const attempted = new Set<string>();
  let request: AbortController | undefined;
  const { start: schedule, stop } = useTimeoutFn(loadNext, 120, { immediate: false });

  function isLoaded(frame: PreviewFrame): boolean {
    return loadedImages.get(frame.href) === frame.image;
  }

  function previewFor(frame: PreviewFrame): Thumbnail | undefined {
    if (isLoaded(frame)) {
      return undefined;
    }
    return previews.get(frame.chapter)?.get(frame.index);
  }

  function markLoaded(frame: PreviewFrame): void {
    loadedImages.set(frame.href, frame.image);
  }

  function markFailed(frame: PreviewFrame): void {
    loadedImages.delete(frame.href);
    schedule();
  }

  async function loadNext(): Promise<void> {
    if (!visible.value || request) {
      return;
    }
    const frame = frames.value.find(
      (frame) => !isLoaded(frame) && !previews.get(frame.chapter)?.has(frame.index) && !attempted.has(frame.href),
    );
    if (!frame) {
      return;
    }

    const controller = new AbortController();
    request = controller;
    try {
      const items = await loadThumbnails(frame.chapter, frame.index, controller.signal);
      if (!controller.signal.aborted) {
        const batch = new Map(previews.get(frame.chapter));
        for (const item of items) {
          if (item.image) {
            batch.set(item.index, item);
          }
        }
        previews.set(frame.chapter, batch);
        attempted.add(frame.href);
      }
    } catch {
      if (!controller.signal.aborted) {
        for (const candidate of frames.value) {
          if (candidate.chapter === frame.chapter) {
            attempted.add(candidate.href);
          }
        }
        attempted.add(frame.href);
      }
    } finally {
      if (request === controller) {
        request = undefined;
        if (visible.value) {
          schedule();
        }
      }
    }
  }

  function cancel(): void {
    stop();
    request?.abort();
    request = undefined;
  }

  watch(
    [frames, visible],
    ([, active]) => {
      if (active) {
        schedule();
      } else {
        cancel();
      }
    },
    { immediate: true, flush: "post" },
  );
  onScopeDispose(cancel);

  return { isLoaded, previewFor, markLoaded, markFailed };
}
