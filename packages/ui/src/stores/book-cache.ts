import { defineStore } from "pinia";
import { onScopeDispose, shallowReactive, shallowRef } from "vue";
import type {
  BookCache,
  BookPageIndex,
  BookProgress,
  BookScope,
  ReadingGallery,
  SiteAdapter,
  ServerBookProgress,
  Thumbnail,
} from "@better-eh/core";
import { t } from "../i18n";
import { isBookBusy } from "../utils/book-cache-status";
import type { BookTask } from "./types/book-cache";

function failureMessage(error: unknown): string {
  if (error instanceof DOMException && error.name === "QuotaExceededError") {
    return t("cache.storage.quota");
  }
  return error instanceof Error ? error.message : t("cache.error.book");
}

/**
 * 在站内导航间保留整本缓存队列，同时只下载一本。
 *
 * @return 画廊缓存进度和任务操作。
 */
export const useBookCacheStore = defineStore("book-cache", () => {
  const tasks = shallowReactive(new Map<string, BookTask>());
  const available = shallowRef(false);
  const serverScope = shallowRef<BookScope>();
  const readError = shallowRef("");
  const removing = shallowRef("");
  const lastRebuild = shallowRef<ReadingGallery>();
  const queue = new Map<
    string,
    {
      /**
       * 已规范化地址的画廊。
       */
      gallery: ReadingGallery;
      /**
       * 轮到本任务时才清除旧缓存。
       */
      rebuild: boolean;
    }
  >();
  let repository: BookCache | undefined;
  let canonical: SiteAdapter["canonicalGalleryUrl"];
  let active: AbortController | undefined;
  let disposed = false;
  let unsubscribe: (() => void) | undefined;

  function key(href: string): string {
    return canonical?.(new URL(href)) ?? href;
  }

  function lookup(href: string) {
    return tasks.get(key(href));
  }

  function pageIndex(href: string, thumbnails: readonly Thumbnail[]) {
    return repository?.pageIndex(key(href), thumbnails);
  }

  function onPageSaved(href: string, listener: (kind: keyof BookPageIndex, index: number) => void) {
    const gallery = key(href);
    return repository?.onPageSaved((book, kind, index) => {
      if (book === gallery) {
        listener(kind, index);
      }
    });
  }

  function readerFailed(href: string) {
    repository?.readerFailed(href);
  }

  function savedStatus(progress: BookProgress) {
    if (progress.complete) {
      return "complete";
    }
    return progress.manual && (progress.unfinished || !progress.skipped) ? "paused" : "partial";
  }

  function onReading(progress: BookProgress, server?: ServerBookProgress, error?: string) {
    const { gallery } = progress;
    const current = tasks.get(gallery.href);
    if (current?.status === "saving" || removing.value === gallery.href) {
      return;
    }
    if (current?.status === "queued" || (current?.status === "failed" && !progress.complete)) {
      tasks.set(gallery.href, { ...current, gallery, progress, server });
      return;
    }
    tasks.set(gallery.href, { gallery, progress, server, error, status: savedStatus(progress) });
  }

  function initialize(adapter: SiteAdapter, source?: BookCache) {
    canonical = adapter.canonicalGalleryUrl;
    repository = source;
    available.value = Boolean(source);
    serverScope.value = source?.serverScope;
    unsubscribe?.();
    unsubscribe = source?.subscribe(onReading);
    void refresh();
    window.addEventListener("focus", refresh);
  }

  async function refresh() {
    if (!repository) {
      return;
    }
    const previous = new Map(tasks);
    try {
      const entries = await repository.list();
      for (const progress of entries) {
        const { gallery } = progress;
        const current = tasks.get(gallery.href);
        const unchanged = current === previous.get(gallery.href);
        previous.delete(gallery.href);
        if (!unchanged || isBookBusy(current)) {
          continue;
        }
        // 聚焦时重新读取本机记录，保留同一任务的服务器校验结果和失败提示。
        if (
          current?.progress?.revision === progress.revision &&
          current.progress.manual === progress.manual &&
          current.progress.unfinished === progress.unfinished &&
          Boolean(current.progress.skipped) === Boolean(progress.skipped)
        ) {
          const newer = (progress.lastCheck?.checkedAt ?? 0) > (current.server?.checkedAt ?? 0);
          const server = newer && (!current.server || current.server.checkedAt) ? progress.lastCheck : current.server;
          tasks.set(gallery.href, { ...current, gallery, progress, server });
        } else {
          tasks.set(gallery.href, { gallery, progress, server: progress.lastCheck, status: savedStatus(progress) });
        }
      }
      for (const [href, task] of previous) {
        if (task === tasks.get(href) && task.progress && !isBookBusy(task)) {
          tasks.delete(href);
        }
      }
      readError.value = "";
    } catch (error) {
      readError.value = failureMessage(error);
    }
  }

  async function inspect(href: string, signal: AbortSignal) {
    const task = lookup(href);
    if (!repository?.inspect || !task?.progress || isBookBusy(task)) {
      return;
    }
    const server = await repository.inspect(task.progress, signal);
    const current = lookup(href);
    if (
      signal.aborted ||
      !current ||
      current.progress?.revision !== task.progress.revision ||
      current.status !== task.status ||
      current.server !== task.server ||
      removing.value === key(href)
    ) {
      return;
    }
    if (!server) {
      throw new Error(t("cache.error.legacyVerify"));
    }
    tasks.set(key(href), {
      ...current,
      server,
      error: current.server?.phase === "failed" && current.status !== "failed" ? undefined : current.error,
    });
  }

  function finishSelection(href: string, error?: string) {
    const task = tasks.get(href);
    if (!task) {
      return;
    }
    const { gallery, progress } = task;
    const server = task.server?.checkedAt || task.server?.phase === "failed" ? task.server : undefined;
    if (progress || error) {
      tasks.set(href, { gallery, progress, server, error, status: progress ? savedStatus(progress) : "failed" });
    } else {
      tasks.delete(href);
    }
  }

  function finishBatch(gallery: ReadingGallery, size: number, error?: string) {
    const task = tasks.get(gallery.href);
    const pending = task?.selection?.slice(size);
    finishSelection(gallery.href, error);
    // 网络同步失败时，继续处理用户已追加的本机下载。
    if (pending?.length && (!error || task?.server)) {
      enqueue(gallery, pending);
    }
  }

  async function drain() {
    const queued = queue.values().next().value;
    if (!repository || disposed || active || !queued) {
      return;
    }
    const { gallery, rebuild } = queued;
    const href = gallery.href;
    queue.delete(href);
    const controller = new AbortController();
    active = controller;
    const selection = tasks.get(href)?.selection;
    let progress = tasks.get(href)?.progress;
    let clearing = rebuild;
    let server: ServerBookProgress | undefined;
    const update = (status: BookTask["status"], error?: string, activePage?: number) => {
      const pending = tasks.get(href)?.selection;
      tasks.set(href, {
        gallery: progress?.gallery ?? gallery,
        progress,
        server,
        status,
        error,
        activePage,
        selection: pending,
        batchSize: selection?.length,
      });
    };
    update("saving");
    try {
      await repository.save(
        gallery,
        controller.signal,
        (saved, remote, activePage, interruption) => {
          if (clearing) {
            clearing = false;
            lastRebuild.value = gallery;
          }
          server = remote;
          progress = saved;
          update("saving", interruption, activePage);
        },
        selection,
        rebuild,
      );
      controller.signal.throwIfAborted();
      if (selection) {
        finishBatch(gallery, selection.length);
      } else {
        update(progress?.complete ? "complete" : "partial");
      }
    } catch (error) {
      const cancelled = controller.signal.aborted;
      if (selection && !cancelled) {
        finishBatch(gallery, selection.length, failureMessage(error));
      } else if (selection) {
        finishSelection(href);
      } else {
        // 服务器未返回最终清单时也要结束忙碌状态，保留已复核的进度和失败页。
        if (server && ["checking", "uploading", "verifying"].includes(server.phase)) {
          server = cancelled ? undefined : { ...server, phase: "failed", upload: undefined };
        }
        update(cancelled ? "paused" : "failed", cancelled ? undefined : failureMessage(error));
      }
    } finally {
      active = undefined;
      void drain();
    }
  }

  function enqueue(gallery: ReadingGallery, selection?: readonly number[], rebuild = false) {
    const href = key(gallery.href);
    const task = tasks.get(href);
    if (!repository || removing.value === href || selection?.length === 0) {
      return false;
    }
    if (isBookBusy(task)) {
      if (selection && task?.selection) {
        // 已交给存储层的批次使用原数组，连续点击追加的页码留到下一批。
        const pages = new Set([...task.selection, ...selection]);
        tasks.set(href, { ...task, selection: [...pages] });
      }
      return false;
    }
    const item = { href, title: gallery.title, pages: gallery.pages, cover: gallery.cover };
    tasks.set(href, { gallery: item, progress: task?.progress, server: task?.server, status: "queued", selection });
    queue.set(href, { gallery: item, rebuild });
    void drain();
    return true;
  }

  function bookTargets(galleries: readonly ReadingGallery[]) {
    const unique = new Map<string, ReadingGallery>();
    for (const gallery of galleries) {
      const href = key(gallery.href);
      const task = tasks.get(href);
      const complete = task?.progress?.complete && (!serverScope.value || task.server?.phase === "verified");
      if (!complete && !isBookBusy(task) && href !== removing.value && !unique.has(href)) {
        unique.set(href, gallery);
      }
    }
    return [...unique.values()];
  }

  function saveBooks(galleries: readonly ReadingGallery[]) {
    let count = 0;
    for (const gallery of bookTargets(galleries)) {
      if (enqueue(gallery)) {
        count++;
      }
    }
    return count;
  }

  function rebuild(gallery: ReadingGallery) {
    return enqueue(gallery, undefined, true);
  }

  function savePages(gallery: ReadingGallery, indexes: readonly number[]) {
    const selection = [...new Set(indexes)].sort((a, b) => a - b);
    enqueue(gallery, selection);
  }

  function toggle(gallery: ReadingGallery) {
    const href = key(gallery.href);
    const task = tasks.get(href);
    if (task?.status === "saving") {
      active?.abort();
    } else if (task?.status === "queued") {
      queue.delete(href);
      finishSelection(href);
    } else if (task?.status !== "complete" || serverScope.value) {
      enqueue(gallery);
    }
  }

  async function remove(href: string) {
    if (!repository || removing.value || tasks.get(href)?.status === "saving" || queue.has(href)) {
      throw new Error(t("cache.error.pauseFirst"));
    }
    removing.value = href;
    try {
      await repository.remove(href);
      tasks.delete(href);
    } finally {
      removing.value = "";
    }
  }

  onScopeDispose(() => {
    disposed = true;
    unsubscribe?.();
    window.removeEventListener("focus", refresh);
    active?.abort();
  });
  return {
    tasks,
    available,
    serverScope,
    readError,
    removing,
    lastRebuild,
    initialize,
    refresh,
    inspect,
    lookup,
    pageIndex,
    onPageSaved,
    readerFailed,
    bookTargets,
    saveBooks,
    rebuild,
    savePages,
    toggle,
    remove,
  };
});
