import { defineStore } from "pinia";
import { computed, onScopeDispose, shallowRef } from "vue";
import type {
  ReadingLibrary,
  ReadingLibraryChange,
  ReadingLibraryRepository,
  ReadingLibrarySection,
  ReadingLibraryWriteResult,
} from "@better-eh/core";
import { t } from "../i18n";

const sections: readonly ReadingLibrarySection[] = ["history", "progress", "later"];

/**
 * 为界面提供阅读库和独立的本地、远端读写状态。
 *
 * @return 当前 Pinia 实例中的阅读库状态和操作。
 */
export const useReadingLibraryStore = defineStore("reading-library", () => {
  const library = shallowRef<ReadingLibrary>({ history: [], later: [] });
  const loadingLibrary = shallowRef(false);
  const savingLibrary = shallowRef(false);
  const refreshing = shallowRef(false);
  const localUnavailable = shallowRef(false);
  const remoteUnavailable = shallowRef(false);
  const remoteSections = shallowRef<readonly ReadingLibrarySection[]>([]);
  const bookmarksBusy = computed(() => sectionBusy("later") || savingLibrary.value);
  const historyByGalleryHref = computed(
    () => new Map(library.value.history.map((entry) => [entry.gallery.href, entry])),
  );
  const savedGalleryUrls = computed(() => new Set(library.value.later.map((entry) => entry.gallery.href)));
  const progressByGalleryHref = computed(() => library.value.progress ?? {});
  const sectionErrors = computed(() => {
    const errors: Partial<Record<ReadingLibrarySection, string>> = {};
    for (const section of sections) {
      if (remoteSections.value.includes(section)) {
        if (remoteUnavailable.value) {
          errors[section] = t("library.list.partialSync");
        }
      } else if (localUnavailable.value) {
        errors[section] = t("library.list.readError");
      }
    }
    return errors;
  });
  let repository: ReadingLibraryRepository | undefined;
  let unsubscribe: (() => void) | undefined;
  let queue = Promise.resolve();

  function sectionBusy(section: ReadingLibrarySection): boolean {
    return loadingLibrary.value || (refreshing.value && remoteSections.value.includes(section));
  }

  function initialize(source: ReadingLibraryRepository): void {
    if (repository) {
      return;
    }
    repository = source;
    remoteSections.value = source.remoteSections;
    unsubscribe = source.subscribe(() => {
      void publish(source);
    });
    void readLibrary();
  }

  function publish(source: ReadingLibraryRepository): Promise<void> {
    queue = queue.then(async () => {
      try {
        const snapshot = await source.read();
        library.value = snapshot.library;
        localUnavailable.value = snapshot.localUnavailable;
      } catch {
        localUnavailable.value = true;
      }
    });
    return queue;
  }

  async function readLibrary(): Promise<void> {
    const source = repository;
    if (!source || loadingLibrary.value || refreshing.value) {
      return;
    }
    loadingLibrary.value = true;
    await publish(source);
    loadingLibrary.value = false;
    if (!source.refresh) {
      return;
    }
    refreshing.value = true;
    try {
      await source.refresh();
      await publish(source);
      remoteUnavailable.value = false;
    } catch {
      remoteUnavailable.value = true;
    } finally {
      refreshing.value = false;
    }
  }

  async function changeLibrary(change: ReadingLibraryChange): Promise<ReadingLibraryWriteResult | undefined> {
    const source = repository;
    const explicit = change.type !== "visit";
    if (!source || (explicit && savingLibrary.value)) {
      return undefined;
    }
    if (explicit) {
      savingLibrary.value = true;
    }
    try {
      const result = await source.apply(change, Date.now());
      if (result.refreshFailed !== undefined) {
        remoteUnavailable.value = result.refreshFailed;
      }
      await publish(source);
      return result;
    } catch {
      return undefined;
    } finally {
      if (explicit) {
        savingLibrary.value = false;
      }
    }
  }

  onScopeDispose(() => {
    unsubscribe?.();
    unsubscribe = undefined;
    repository = undefined;
  });

  return {
    library,
    loadingLibrary,
    savingLibrary,
    sectionBusy,
    sectionErrors,
    bookmarksBusy,
    historyByGalleryHref,
    progressByGalleryHref,
    savedGalleryUrls,
    initialize,
    readLibrary,
    changeLibrary,
  };
});
