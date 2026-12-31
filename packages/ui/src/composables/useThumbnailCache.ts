import { useEventListener } from "@vueuse/core";
import { computed, shallowReactive, shallowRef, watch } from "vue";
import type { BookPageIndex, GalleryPage } from "@better-eh/core";
import { t } from "../i18n";
import { useBookCacheStore } from "../stores/book-cache";
import { isBookBusy } from "../utils/book-cache-status";
import type { ThumbnailCacheStatus } from "./types/thumbnail-cache";

function pageSets(index: BookPageIndex) {
  return { readers: new Set(index.readers), images: new Set(index.images) };
}

function savedStatus(source: string, complete: boolean, reader: boolean, image: boolean): ThumbnailCacheStatus {
  if (!complete && (reader || image)) {
    const resource = reader ? t("cache.resource.readerPages") : t("cache.resource.images");
    return {
      status: "partial",
      label: "1/2",
      description: t("cache.status.partialDetail", { source, resource }),
      steps: 1,
    };
  }
  const label = complete ? t("cache.status.cached") : t("cache.status.notCached");
  return {
    status: complete ? "complete" : "empty",
    label,
    description: t("cache.source.status", { source, status: label }),
  };
}

/**
 * 依据正文页和图片的实际存储状态标记详情缩略图。
 *
 * @param gallery 当前详情，翻到下一批时会追加缩略图。
 * @return 当前缓存来源以及按页码查询状态的方法。
 */
export function useThumbnailCache(gallery: () => Pick<GalleryPage, "href" | "thumbnails">) {
  const cache = useBookCacheStore();
  const task = computed(() => cache.lookup(gallery().href));
  const local = shallowRef<ReturnType<typeof pageSets>>();
  const readFailed = shallowRef(false);
  const refresh = shallowRef(0);
  const remote = shallowRef(false);
  const scope = computed(() => (remote.value ? cache.serverScope : "all"));
  const server = computed(() => task.value?.server?.pageIndex);
  const confirmed = computed<ReturnType<typeof pageSets> | undefined>((previous) => {
    if (server.value) {
      return pageSets(server.value);
    }
    // 选页校验进行时，其余页仍展示最近一次服务器清单。
    return task.value?.selection || task.value?.server?.phase === "failed" ? previous : undefined;
  });
  const missing = computed(() => task.value?.progress?.skipped);
  const failed = computed(() => new Set(missing.value?.pages));
  const failedThumbs = computed(() => new Set(missing.value?.thumbnails));
  const selected = computed(() => task.value?.selection);
  const selection = computed(() => new Map(selected.value?.map((index, position) => [index, position])));
  const processed = computed(() => {
    const current = task.value;
    if (current?.activePage) {
      return (selection.value.get(current.activePage) ?? -1) + 1;
    }
    return current?.status === "saving" && current.server ? (current.batchSize ?? 0) : 0;
  });
  const busy = computed(() => !task.value?.selection && isBookBusy(task.value));
  const failedRemote = computed(() => new Set(task.value?.server?.failedPages));
  const failures = computed(() => {
    const indexes = remote.value ? failedRemote.value : new Set([...failed.value, ...failedThumbs.value]);
    return [...indexes].filter((index) => !selection.value.has(index));
  });

  useEventListener(window, "focus", () => refresh.value++);
  watch(
    () => cache.lastRebuild,
    (book) => {
      if (book && book.href === task.value?.gallery.href) {
        local.value = undefined;
        refresh.value++;
      }
    },
  );
  watch(
    [() => gallery().href, () => gallery().thumbnails, refresh],
    async ([href, thumbnails], previous, onCleanup) => {
      if (href !== previous[0]) {
        local.value = undefined;
        remote.value = false;
      }
      readFailed.value = false;
      if (!cache.available || !thumbnails.length) {
        return;
      }
      // 先订阅再读键，合并查询期间已提交的资源，避免旧快照覆盖新进度。
      const pages = { readers: shallowReactive(new Set<number>()), images: shallowReactive(new Set<number>()) };
      const stop = cache.onPageSaved(href, (kind, index) => pages[kind].add(index));
      let cancelled = false;
      onCleanup(() => {
        cancelled = true;
        stop?.();
      });
      try {
        const saved = await cache.pageIndex(href, thumbnails);
        if (!cancelled && saved) {
          for (const index of saved.readers) {
            pages.readers.add(index);
          }
          for (const index of saved.images) {
            pages.images.add(index);
          }
          local.value = pages;
        }
      } catch {
        if (!cancelled) {
          readFailed.value = true;
          local.value = undefined;
        }
      }
    },
    { immediate: true },
  );

  function runningStatus(index: number, complete: boolean, partial: boolean): ThumbnailCacheStatus | undefined {
    const position = selection.value.get(index);
    if (position !== undefined && position >= processed.value) {
      return { status: "queued", label: t("cache.status.queued"), description: t("cache.status.waiting") };
    }
    if (remote.value) {
      if (position !== undefined) {
        return { status: "saving", label: t("cache.status.syncing"), description: t("cache.status.fillAndSync") };
      }
      return;
    }
    if (task.value?.activePage !== index) {
      return;
    }
    if (complete) {
      return { status: "saving", label: t("cache.status.retrying"), description: t("cache.status.retryingThumbnail") };
    }
    const steps = partial ? 1 : 0;
    return {
      status: "saving",
      label: partial ? "1/2" : t("cache.status.caching"),
      description: t("cache.status.localCaching", { steps }),
      steps,
    };
  }

  const source = computed(() => (remote.value ? t("cache.source.server") : t("cache.source.local")));
  const unknownStatus = computed<ThumbnailCacheStatus>(() => {
    const label = remote.value
      ? t("cache.status.pendingCheck")
      : readFailed.value
        ? t("cache.status.readFailed")
        : t("cache.status.reading");
    return { status: "unknown", label, description: t("cache.source.status", { source: source.value, status: label }) };
  });

  function pageStatus(index: number): ThumbnailCacheStatus | undefined {
    if (!cache.available) {
      return;
    }
    const pages = remote.value ? confirmed.value : local.value;
    const reader = Boolean(pages?.readers.has(index));
    const image = Boolean(pages?.images.has(index));
    const complete = (scope.value === "images" || reader) && (scope.value === "pages" || image);
    const previewFailed = !remote.value && failedThumbs.value.has(index);
    if (!complete || previewFailed || remote.value) {
      const running = runningStatus(index, complete, reader || image);
      if (running) {
        return running;
      }
    }
    if (remote.value && failedRemote.value.has(index)) {
      return {
        status: "failed",
        label: t("cache.status.syncFailed"),
        description: t("cache.status.serverVerifyFailed"),
      };
    }
    if (!pages) {
      return unknownStatus.value;
    }
    if (!remote.value && !complete && failed.value.has(index)) {
      return {
        status: "failed",
        label: t("cache.status.failed"),
        description: t("cache.status.localFailure", {
          resource: reader ? t("cache.resource.images") : t("cache.resource.readerPages"),
        }),
      };
    }
    if (previewFailed) {
      return {
        status: "failed",
        label: t("cache.status.previewFailure"),
        retryPreview: complete,
        description: t("cache.status.thumbnailFailure", {
          status: complete ? t("cache.status.cached") : t("cache.status.incomplete"),
        }),
      };
    }
    return savedStatus(source.value, complete, reader, image);
  }

  function pageState(index: number) {
    const state = pageStatus(index);
    const actionable =
      !busy.value &&
      !selection.value.has(index) &&
      (state?.status === "empty" || state?.status === "failed" || state?.status === "partial");
    return { state, actionable };
  }

  return { remote, scope, failedThumbs, pageState, busy, failures, task };
}
