import { defineStore } from "pinia";
import { shallowReactive } from "vue";
import type { ReaderFrame } from "@better-eh/core";

const readerImageLimit = 48 * 12;

function readerImageKey(href: string): string {
  const url = new URL(href);
  return url.origin + url.pathname.replace(/\/$/, "");
}

/**
 * 维护当前阅读器已成功切换的备用图源。
 *
 * @return 阅读图源的内存记录。
 */
export const usePageCacheStore = defineStore("page-cache", () => {
  const readerImages = shallowReactive(new Map<string, ReaderFrame>());

  function getReaderImage(href: string): ReaderFrame | undefined {
    return readerImages.get(readerImageKey(href));
  }

  function setReaderImage(frame: ReaderFrame): void {
    const key = readerImageKey(frame.href);
    readerImages.delete(key);
    readerImages.set(key, frame);
    const oldest = readerImages.keys().next();
    if (readerImages.size > readerImageLimit && !oldest.done) {
      readerImages.delete(oldest.value);
    }
  }

  function forgetReaderImage(href: string, image: string): boolean {
    const key = readerImageKey(href);
    return readerImages.get(key)?.image === image && readerImages.delete(key);
  }
  return { getReaderImage, setReaderImage, forgetReaderImage };
});
