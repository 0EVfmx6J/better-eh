import { defineStore } from "pinia";
import { shallowRef, triggerRef } from "vue";
import type { CatalogPage, GalleryFavorite, GalleryPage, RateLimitedPage } from "@better-eh/core";
import type { GalleryScrollPosition } from "../utils/types/gallery-scroll";
import type { ReaderSnapshot } from "./types/paged-history";

interface PageSnapshot extends GalleryScrollPosition {
  /**
   * 用于读取或恢复该记录的页面地址。
   */
  url: string;
  /**
   * 解析后的页面数据。
   */
  page: CatalogPage | GalleryPage | RateLimitedPage;
}

const snapshotLimit = 12;

/**
 * 为浏览器历史条目保留列表、画廊和阅读器的快照。
 *
 * @return 当前 Pinia 实例中的浏览器历史快照存储。
 */
export const usePagedHistoryStore = defineStore("paged-history", () => {
  const snapshots = shallowRef({
    catalog: new Map<string, PageSnapshot>(),
    gallery: new Map<string, PageSnapshot>(),
    "rate-limited": new Map<string, PageSnapshot>(),
    reader: new Map<string, ReaderSnapshot>(),
  });

  function remember<T>(id: string, snapshot: T, entries: Map<string, T>): void {
    const { catalog, gallery, reader, "rate-limited": rateLimited } = snapshots.value;
    catalog.delete(id);
    gallery.delete(id);
    rateLimited.delete(id);
    reader.delete(id);
    entries.set(id, snapshot);
    if (entries.size > snapshotLimit) {
      const oldest = entries.keys().next();
      if (!oldest.done) {
        entries.delete(oldest.value);
      }
    }
    triggerRef(snapshots);
  }

  function save(id: string, snapshot: PageSnapshot): void {
    remember(id, snapshot, snapshots.value[snapshot.page.kind]);
  }

  function saveReader(id: string, snapshot: ReaderSnapshot): void {
    remember(id, snapshot, snapshots.value.reader);
  }

  function restore(id: string | undefined, url: string): PageSnapshot | undefined {
    const { catalog, gallery, "rate-limited": rateLimited } = snapshots.value;
    const snapshot = id && (catalog.get(id) ?? gallery.get(id) ?? rateLimited.get(id));
    if (snapshot && snapshot.url === url) {
      return snapshot;
    }
  }

  function restoreReader(id: string | undefined, url: string): ReaderSnapshot | undefined {
    const snapshot = id && snapshots.value.reader.get(id);
    if (snapshot && snapshot.url === url) {
      return snapshot;
    }
  }

  function clearCatalogs(matches?: (url: string) => boolean): void {
    const { catalog } = snapshots.value;
    if (!matches) {
      catalog.clear();
    } else {
      for (const [id, snapshot] of catalog) {
        if (matches(snapshot.url)) {
          catalog.delete(id);
        }
      }
    }
    triggerRef(snapshots);
  }

  function updateGalleryFavorite(matches: (url: string) => boolean, favorite: GalleryFavorite): void {
    for (const snapshot of snapshots.value.gallery.values()) {
      if (snapshot.page.kind === "gallery" && matches(snapshot.url)) {
        snapshot.page = { ...snapshot.page, favorite, favoriteNeedsRefresh: false };
      }
    }
  }

  return { snapshots, save, restore, saveReader, restoreReader, clearCatalogs, updateGalleryFavorite };
});
