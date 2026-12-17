import { useEventListener } from "@vueuse/core";
import { computed, shallowReactive, shallowRef, watch } from "vue";
import type { BookPageIndex, GalleryPage } from "@better-eh/core";
import { useBookCacheStore } from "../stores/book-cache";
import type { ThumbnailCacheStatus } from "./types/thumbnail-cache";

function pageSets(index: BookPageIndex) {
  return { readers: new Set(index.readers), images: new Set(index.images) };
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
  const busy = computed(
    () => !task.value?.selection && (task.value?.status === "queued" || task.value?.status === "saving"),
  );
  const failedRemote = computed(() => new Set(task.value?.server?.failedPages));
  const failures = computed(() => {
    const indexes = remote.value ? failedRemote.value : new Set([...failed.value, ...failedThumbs.value]);
    return [...indexes].filter((index) => !selection.value.has(index));
  });

  useEventListener(window, "focus", () => refresh.value++);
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
      return { status: "queued", label: "排队中", description: "等待缓存" };
    }
    if (remote.value) {
      if (position !== undefined) {
        return { status: "saving", label: "同步中", description: "正在补齐并同步此页" };
      }
      return;
    }
    if (task.value?.activePage !== index) {
      return;
    }
    if (complete) {
      return { status: "saving", label: "重试中", description: "正在重试缩略图" };
    }
    const steps = partial ? 1 : 0;
    return { status: "saving", label: partial ? "1/2" : "缓存中", description: `本机缓存中 ${steps}/2`, steps };
  }

  function pageStatus(index: number): ThumbnailCacheStatus | undefined {
    if (!cache.available) {
      return;
    }
    const source = remote.value ? "服务器" : "本机";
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
      return { status: "failed", label: "同步失败", description: "服务器复核失败，可重新同步这一页" };
    }
    if (!pages) {
      const label = remote.value ? "待校验" : readFailed.value ? "读取失败" : "读取中";
      return { status: "unknown", label, description: source + label };
    }
    if (!remote.value && !complete && failed.value.has(index)) {
      return { status: "failed", label: "缓存失败", description: `本机${reader ? "正文图片" : "阅读页"}缓存失败` };
    }
    if (previewFailed) {
      return {
        status: "failed",
        label: "预览失败",
        retryPreview: complete,
        description: `本机缩略图缓存失败，正文${complete ? "已缓存" : "未完整缓存"}`,
      };
    }
    if (complete) {
      return { status: "complete", label: "已缓存", description: `${source}已缓存` };
    }
    if (reader || image) {
      const saved = reader ? "阅读页" : "正文图片";
      return { status: "partial", label: "1/2", description: `${source}缓存进度 1/2，已保存${saved}`, steps: 1 };
    }
    return { status: "empty", label: "未缓存", description: `${source}未缓存` };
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
