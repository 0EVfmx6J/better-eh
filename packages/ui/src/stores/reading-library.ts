import { defineStore } from "pinia";
import { computed, onScopeDispose, shallowRef } from "vue";
import type { ReadingLibrary, ReadingLibraryChange, ReadingLibraryRepository } from "@better-eh/core";

/**
 * 为界面提供阅读库和读写状态。
 *
 * @return 当前 Pinia 实例中的阅读库状态和操作。
 */
export const useReadingLibraryStore = defineStore("reading-library", () => {
  const library = shallowRef<ReadingLibrary>({ history: [], later: [] });
  const loadingLibrary = shallowRef(false);
  const savingLibrary = shallowRef(false);
  const libraryError = shallowRef("");
  const bookmarksBusy = computed(() => loadingLibrary.value || savingLibrary.value);
  const historyByGalleryHref = computed(
    () => new Map(library.value.history.map((entry) => [entry.gallery.href, entry])),
  );
  const savedGalleryUrls = computed(() => new Set(library.value.later.map((entry) => entry.gallery.href)));
  const progressByGalleryHref = computed(() => library.value.progress ?? {});
  let repository: ReadingLibraryRepository | undefined;
  let unsubscribe: (() => void) | undefined;
  let queue = Promise.resolve();

  function initialize(source: ReadingLibraryRepository): void {
    if (repository) {
      return;
    }
    repository = source;
    unsubscribe = source.subscribe?.((updated) => {
      void enqueue(() => (updated ? Promise.resolve(updated) : source.read()), "无法读取阅读记录。");
    });
    void readLibrary();
  }

  function enqueue(read: () => Promise<ReadingLibrary>, error: string): Promise<boolean> {
    // 跨标签页收到的刷新也走同一队列，防止较旧的读取结果晚到后覆盖新状态。
    const result = queue.then(async () => {
      try {
        library.value = await read();
        return true;
      } catch (reason) {
        libraryError.value =
          reason instanceof Error && !["TypeError", "AbortError"].includes(reason.name) ? reason.message : error;
        return false;
      }
    });
    queue = result.then(() => undefined);
    return result;
  }

  async function readLibrary(): Promise<void> {
    const source = repository;
    if (!source || loadingLibrary.value) {
      return;
    }
    loadingLibrary.value = true;
    libraryError.value = "";
    try {
      await enqueue(() => source.read(), "无法读取阅读记录。");
    } finally {
      loadingLibrary.value = false;
    }
  }

  async function changeLibrary(change: ReadingLibraryChange): Promise<boolean> {
    const source = repository;
    if (!source) {
      return false;
    }
    const changedAt = Date.now();
    if (change.type === "visit") {
      return enqueue(() => source.apply(change, changedAt), "无法保存浏览历史。");
    }
    if (savingLibrary.value) {
      return false;
    }
    savingLibrary.value = true;
    libraryError.value = "";
    try {
      return await enqueue(() => source.apply(change, changedAt), "无法保存阅读记录，请重试。");
    } finally {
      savingLibrary.value = false;
    }
  }

  onScopeDispose(() => {
    unsubscribe?.();
    unsubscribe = undefined;
    repository = undefined;
  });

  return {
    library,
    libraryError,
    loadingLibrary,
    savingLibrary,
    bookmarksBusy,
    historyByGalleryHref,
    progressByGalleryHref,
    savedGalleryUrls,
    initialize,
    readLibrary,
    changeLibrary,
  };
});
