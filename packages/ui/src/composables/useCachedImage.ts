import { onWatcherCleanup, shallowRef } from "vue";
import type { ReaderImageLoader } from "@better-eh/core";
import { retainGalleryImageUrl } from "../utils/retainGalleryImageUrl";

type ReadImage = (signal: AbortSignal, onOrigin: () => void) => ReturnType<ReaderImageLoader>;

/**
 * 管理图片从缓存读取、浏览器解码到显示成功后回填的生命周期。
 *
 * @return 当前图源、预览和失败状态，以及供图源监听器和图片事件调用的方法。
 */
export function useCachedImage() {
  const source = shallowRef<string>();
  const showPreview = shallowRef(false);
  const unavailable = shallowRef(false);
  let origin: string | undefined;
  let cacheImage: (() => void) | undefined;

  /**
   * 从 watch 回调同步调用，切换图片、隐藏图源和卸载组件都会释放旧请求。
   */
  async function load(url?: string, read?: ReadImage) {
    origin = url;
    cacheImage = undefined;
    unavailable.value = false;
    showPreview.value = !read;
    source.value = read ? undefined : url;
    if (!read || !url) {
      return;
    }
    const request = new AbortController();
    let objectUrl: ReturnType<typeof retainGalleryImageUrl> | undefined;
    onWatcherCleanup(() => {
      request.abort();
      objectUrl?.release();
    });
    const result = await read(request.signal, () => {
      if (!request.signal.aborted) {
        showPreview.value = true;
      }
    }).catch(() => undefined);
    if (request.signal.aborted) {
      return;
    }
    objectUrl = result && retainGalleryImageUrl(result.image);
    cacheImage = result?.cache;
    if (!objectUrl) {
      showPreview.value = true;
    }
    source.value = objectUrl?.url ?? url;
  }

  function loaded() {
    cacheImage?.();
    cacheImage = undefined;
  }

  function failed() {
    // WebKit 会为等待读取时的空图源派发错误，只有缓存图片解码失败时才直连原站。
    if (!source.value) {
      return;
    }
    cacheImage = undefined;
    if (source.value !== origin) {
      showPreview.value = true;
      source.value = origin;
    } else {
      unavailable.value = true;
    }
  }

  return { source, unavailable, showPreview, load, loaded, failed };
}
