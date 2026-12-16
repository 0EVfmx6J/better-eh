import { useIntersectionObserver } from "@vueuse/core";
import { inject, shallowRef, watch, type Ref } from "vue";
import { galleryImageLoaderKey } from "../utils/galleryImageLoaderKey";
import { useCachedImage } from "./useCachedImage";

/**
 * 为即将显示的画廊图片选择缓存或原站地址，并管理临时图源。
 *
 * @param image 原站图片地址。
 * @param target 用于判断图片何时可见的元素。
 * @param eager 是否立即读取图片。
 * @param galleryPage 缩略图所属批次的详情地址。
 * @param cover 详情页封面所属的画廊地址。
 * @return 当前图源及处理加载结果的方法。
 */
export function useGalleryImage(
  image: () => string | undefined,
  target: Readonly<Ref<HTMLElement | null>>,
  eager: () => boolean,
  galleryPage?: () => string | undefined,
  cover?: () => string | undefined,
) {
  const loadImage = inject(galleryImageLoaderKey, undefined);
  const { source, unavailable, load, loaded, failed } = useCachedImage();
  const visible = shallowRef(false);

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
    [image, () => !loadImage || eager() || visible.value, () => galleryPage?.(), () => cover?.()],
    ([url, ready, galleryPageHref, coverHref]) => {
      if (!ready || !url || !loadImage) {
        return load(ready ? url : undefined);
      }
      return load(url, (signal) => loadImage(url, signal, galleryPageHref, coverHref));
    },
    { immediate: true },
  );

  return { source, loaded, failed, unavailable };
}
