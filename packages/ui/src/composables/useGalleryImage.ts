import { useIntersectionObserver } from "@vueuse/core";
import { inject, shallowRef, watch, type Ref } from "vue";
import { galleryImageLoaderKey } from "../utils/galleryImageLoaderKey";
import { retainGalleryImageUrl } from "../utils/retainGalleryImageUrl";

/**
 * 为即将显示的画廊图片选择缓存或原站地址，并管理临时图源。
 *
 * @param image 原站图片地址。
 * @param target 用于判断图片何时可见的元素。
 * @param eager 是否立即读取图片。
 * @param galleryPage 缩略图所属批次的详情地址。
 * @return 当前图源及处理加载结果的方法。
 */
export function useGalleryImage(
  image: () => string | undefined,
  target: Readonly<Ref<HTMLElement | null>>,
  eager: () => boolean,
  galleryPage?: () => string | undefined,
) {
  const loadImage = inject(galleryImageLoaderKey, undefined);
  const source = shallowRef<string>();
  const visible = shallowRef(false);
  let cacheImage: (() => void) | undefined;

  if (loadImage) {
    const { stop, isSupported } = useIntersectionObserver(
      target,
      ([entry]) => {
        if (entry?.isIntersecting) {
          visible.value = true;
          stop();
        }
      },
      { rootMargin: "240px" },
    );
    visible.value = !isSupported.value;
  }

  watch(
    [image, () => !loadImage || eager() || visible.value, () => galleryPage?.()],
    ([url, ready, galleryPageHref], _, onCleanup) => {
      cacheImage = undefined;
      source.value = undefined;
      if (!loadImage) {
        source.value = url;
        return;
      }
      if (!url || !ready) {
        return;
      }

      const request = new AbortController();
      let objectUrl: ReturnType<typeof retainGalleryImageUrl> | undefined;
      onCleanup(() => {
        request.abort();
        objectUrl?.release();
      });
      void loadImage(url, request.signal, galleryPageHref)
        .catch(() => undefined)
        .then((result) => {
          if (!request.signal.aborted) {
            objectUrl = result && retainGalleryImageUrl(result.image);
            cacheImage = result?.cache;
            source.value = objectUrl?.url ?? url;
          }
        });
    },
    { immediate: true },
  );

  function loaded(): void {
    cacheImage?.();
    cacheImage = undefined;
  }

  function failed(): void {
    cacheImage = undefined;
    source.value = image();
  }

  return { source, loaded, failed };
}
