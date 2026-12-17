import { computed, onScopeDispose, shallowReactive, watch, type Ref } from "vue";
import type { ReaderFrame } from "@better-eh/core";
import { t } from "../i18n";
import { useBookCacheStore } from "../stores/book-cache";
import { usePageCacheStore } from "../stores/page-cache";

/**
 * 记录已经加载的正文图，管理失败图的重试和原图切换。
 *
 * @param frames 当前已加载的阅读帧，包含实际图片地址。
 * @param revision 换页时递增，用来清理上一轮加载留下的状态。
 * @param loadImage 从原站重新读取指定帧的回调。
 * @param viewActive 可选的增强界面活动状态，离开界面时可暂停工作。
 * @return 正文图片状态和失败重试、原图切换的操作。
 */
export function useReaderImages<T extends ReaderFrame>(
  frames: Readonly<Ref<readonly T[]>>,
  revision: Readonly<Ref<number>>,
  loadImage: (frame: ReaderFrame, signal: AbortSignal) => Promise<ReaderFrame>,
  viewActive?: Readonly<Ref<boolean>>,
) {
  const cache = usePageCacheStore();
  const books = useBookCacheStore();
  const brokenImages = shallowReactive(new Set<string>());
  const imageRetryErrors = shallowReactive(new Map<string, string>());
  const requests = shallowReactive(new Map<string, AbortController>());
  const sizes = shallowReactive(new Map<string, Pick<HTMLImageElement, "width" | "height">>());
  const replacements = shallowReactive(new Map<string, ReaderFrame>());
  const readerFrames = computed(() =>
    frames.value.map((frame) => {
      const replacement = replacements.get(frame.href) ?? cache.getReaderImage(frame.href);
      return replacement
        ? { ...frame, ...replacement, href: frame.href, originalHref: replacement.originalHref ?? frame.originalHref }
        : frame;
    }),
  );

  function cancelRetries(): void {
    for (const request of requests.values()) {
      request.abort();
    }
    requests.clear();
  }

  watch(
    revision,
    () => {
      cancelRetries();
      brokenImages.clear();
      imageRetryErrors.clear();
      replacements.clear();
      sizes.clear();
    },
    { flush: "sync" },
  );
  if (viewActive) {
    watch(viewActive, (active) => {
      if (!active) {
        cancelRetries();
      }
    });
  }
  onScopeDispose(cancelRetries);

  function markBroken(frame: ReaderFrame): void {
    const { href, image } = frame;
    const initial = frames.value.find((item) => item.href === href);
    const replaced = replacements.get(href);
    const cached = cache.getReaderImage(href);
    // 忽略已换掉的图片后续触发的事件。
    if (!initial || (replaced ?? cached ?? initial).image !== image) {
      return;
    }
    const expired = cache.forgetReaderImage(href, image);
    if (expired && !replaced && initial.image !== image) {
      return;
    }
    brokenImages.add(href);
    books.readerFailed(href);
  }

  function rememberImage(
    frame: ReaderFrame,
    size: {
      /**
       * 宽度，单位为像素。
       */
      width: number;
      /**
       * 高度，单位为像素。
       */
      height: number;
    },
  ): void {
    sizes.set(frame.image, size);
    const candidate = replacements.get(frame.href);
    if (candidate?.image !== frame.image) {
      return;
    }
    const initial = frames.value.find((item) => item.href === frame.href);
    // 替换图成功加载后才写进缓存，避免下一次打开又读到无效图址。
    if (initial && initial.image !== frame.image) {
      cache.setReaderImage({ ...frame, ...size, recovering: undefined });
    }
    if (candidate.recovering) {
      replacements.delete(frame.href);
    }
  }

  function canRetry(href: string): boolean {
    return !requests.has(href) && viewActive?.value !== false;
  }

  function loadOriginalImage(frame: ReaderFrame): void {
    const { href, originalHref } = frame;
    if (!originalHref || !canRetry(href)) {
      return;
    }
    replacements.set(href, { ...frame, image: originalHref, recovering: true });
    imageRetryErrors.delete(href);
    brokenImages.delete(href);
  }

  async function retryImage(frame: ReaderFrame): Promise<void> {
    const { href } = frame;
    if (!canRetry(href)) {
      return;
    }
    imageRetryErrors.delete(href);
    if (!frame.reloadHref) {
      const source = frame.image === frame.originalHref ? frames.value.find((item) => item.href === href) : frame;
      replacements.set(href, { ...(source ?? frame), recovering: true });
      brokenImages.delete(href);
      return;
    }

    const request = new AbortController();
    requests.set(href, request);
    try {
      const replacement = await loadImage(frame, request.signal);
      if (request.signal.aborted) {
        return;
      }
      replacements.set(href, { ...replacement, recovering: true });
      brokenImages.delete(href);
    } catch (error) {
      if (!request.signal.aborted) {
        imageRetryErrors.set(href, error instanceof Error ? error.message : t("reader.image.reloadError"));
      }
    } finally {
      if (requests.get(href) === request) {
        requests.delete(href);
      }
    }
  }

  return {
    readerFrames,
    sizes,
    brokenImages,
    imageRetryErrors,
    retryingImages: requests,
    markBroken,
    rememberImage,
    retryImage,
    loadOriginalImage,
  };
}
