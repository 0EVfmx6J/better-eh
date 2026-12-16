import { useTimeoutFn } from "@vueuse/core";
import { onScopeDispose, shallowReactive, watch, type Ref } from "vue";
import type { ReaderFrame, Thumbnail } from "@better-eh/core";
import { useThumbnailBatch } from "./useThumbnailBatch";

interface PreviewFrame extends ReaderFrame {
  /**
   * 章节在当前阅读队列中的索引，从零开始。
   */
  chapter: number;
}

/**
 * 为视口中尚未显示正文的阅读帧加载预览缩略图。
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
  const { previews, load, cancel } = useThumbnailBatch(loadThumbnails);
  const loadedImages = shallowReactive(new Map<string, string>());
  const attempted = new Set<string>();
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

  function loadNext(): void {
    if (!visible.value) {
      return;
    }
    const frame = frames.value.find(
      (frame) => !isLoaded(frame) && !previews.get(frame.chapter)?.has(frame.index) && !attempted.has(frame.href),
    );
    if (!frame) {
      return;
    }

    void load(frame.chapter, frame.index, (success) => {
      if (!success) {
        attempted.add(frame.href);
        for (const candidate of frames.value) {
          if (candidate.chapter === frame.chapter) {
            attempted.add(candidate.href);
          }
        }
      }
      if (visible.value) {
        schedule();
      }
    });
  }

  watch(
    [frames, visible],
    ([, active]) => {
      if (active) {
        schedule();
      } else {
        stop();
        cancel();
      }
    },
    { immediate: true, flush: "post" },
  );
  onScopeDispose(stop);

  return { isLoaded, previewFor, markLoaded, markFailed };
}
