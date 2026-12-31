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
import { useBookCacheStore } from "./book-cache";

const sections: readonly ReadingLibrarySection[] = ["history", "progress", "later"];
type CoverLoader = (href: string, signal: AbortSignal) => Promise<string | undefined>;

/**
 * 为界面提供阅读库和独立的本地、远端读写状态。
 *
 * @return 当前 Pinia 实例中的阅读库状态和操作。
 */
export const useReadingLibraryStore = defineStore("reading-library", () => {
  const books = useBookCacheStore();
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
  let loadGalleryCover: CoverLoader | undefined;
  let unsubscribe: (() => void) | undefined;
  let queue = Promise.resolve();

  function sectionBusy(section: ReadingLibrarySection): boolean {
    return loadingLibrary.value || (refreshing.value && remoteSections.value.includes(section));
  }

  function initialize(source: ReadingLibraryRepository, loadCover: CoverLoader): void {
    if (repository) {
      return;
    }
    repository = source;
    loadGalleryCover = loadCover;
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

  function knownCover(href: string) {
    return historyByGalleryHref.value.get(href)?.gallery.cover ?? books.lookup(href)?.gallery.cover;
  }

  async function resolveCover(href: string, signal?: AbortSignal) {
    const existing = knownCover(href);
    if (existing || !loadGalleryCover) {
      return existing;
    }
    // 直达阅读页时可能没有详情记录。限流或超时也要保存书签。
    try {
      return await loadGalleryCover(href, signal ?? AbortSignal.timeout(4000));
    } catch {
      return undefined;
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
      const time = Date.now();
      if (change.type === "save-for-later" && !change.gallery.cover) {
        const { gallery } = change;
        const cover = await resolveCover(gallery.href);
        change = { ...change, gallery: { ...gallery, cover } };
      }
      const result = await source.apply(change, time);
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
    loadGalleryCover = undefined;
  });

  return {
    library,
    loadingLibrary,
    savingLibrary,
    sectionBusy,
    sectionErrors,
    bookmarksBusy,
    historyByGalleryHref,
    knownCover,
    resolveCover,
    progressByGalleryHref,
    savedGalleryUrls,
    initialize,
    readLibrary,
    changeLibrary,
  };
});
