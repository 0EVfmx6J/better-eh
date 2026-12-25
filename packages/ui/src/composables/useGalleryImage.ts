import { useIntersectionObserver } from "@vueuse/core";
import { inject, shallowRef, watch, type Ref } from "vue";
import { galleryImageLoaderKey } from "../utils/galleryImageLoaderKey";
import { useCachedImage } from "./useCachedImage";

/**
 * 为即将显示的画廊图片选择缓存或原站地址，并管理临时图源。
 *
 * @param image 原站图片地址。
 * @param target 用于判断图片何时可见的图片容器。
 * @param eager 是否立即读取图片。
 * @param galleryPage 缩略图所属批次的详情地址。
 * @param cover 详情页封面所属的画廊地址。
 * @return 当前图源、显示状态及处理图片加载结果的方法。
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
  const ready = shallowRef(false);

  if (loadImage) {
    const { stop, isSupported } = useIntersectionObserver(
      target,
      (entries) => {
        // 快速滚动时，同一张图的离开和进入可能一起送达，以最后一次状态为准。
        if (entries.at(-1)?.isIntersecting) {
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
    ([url, canLoad, galleryPageHref, coverHref]) => {
      if (!canLoad || !url || !loadImage) {
        return load(canLoad ? url : undefined);
      }
      return load(url, (signal) => loadImage(url, signal, galleryPageHref, coverHref));
    },
    { immediate: true },
  );

  watch(source, () => {
    ready.value = false;
  });

  function settle(event: Event) {
    // 以图源为 key 替换图片后，旧节点的事件不能结束骨架或触发缓存回填。
    const picture = event.currentTarget;
    if (!(picture instanceof HTMLImageElement) || !target.value?.contains(picture)) {
      return;
    }
    if (event.type === "load") {
      ready.value = true;
      loaded();
    } else {
      failed();
    }
  }

  return { source, ready, unavailable, settle };
}
