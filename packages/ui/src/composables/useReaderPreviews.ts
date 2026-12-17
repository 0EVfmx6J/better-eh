import { watch } from "vue";
import type { ChapterFrame } from "../utils/types/reader-frames";
import type { useNavigation } from "./useNavigation";
import { useThumbnailBatch } from "./useThumbnailBatch";

type PreviewFrame = Pick<ChapterFrame, "chapter" | "index">;

/**
 * 同一阅读会话的图片共用缩略图批次，按需加载仍在等待正文的页。
 *
 * @param navigation 阅读会话版本和缩略图读取方法。
 * @return 按章节和页码查询预览、登记与取消加载的方法。
 */
export function useReaderPreviews(navigation: ReturnType<typeof useNavigation>) {
  const { readerRevision, loadReaderThumbnails } = navigation;
  const { previews, load, cancel } = useThumbnailBatch(loadReaderThumbnails);
  const pending = new Set<PreviewFrame>();
  watch(
    readerRevision,
    () => {
      cancel();
      pending.clear();
      previews.clear();
    },
    { flush: "sync" },
  );

  function loadNext() {
    for (const { chapter, index } of pending) {
      if (previews.get(chapter)?.has(index)) {
        continue;
      }
      void load(chapter, index, (success) => {
        if (!success) {
          // 同一章节的详情请求失败时，避免每张等待中的图片都重试一次。
          for (const frame of pending) {
            if (frame.chapter === chapter) {
              pending.delete(frame);
            }
          }
        }
        loadNext();
      });
      return;
    }
  }

  function requestPreview(frame: PreviewFrame) {
    pending.add(frame);
    loadNext();
    return () => {
      pending.delete(frame);
      if (!pending.size) {
        cancel();
      }
    };
  }

  return { previews, requestPreview };
}
