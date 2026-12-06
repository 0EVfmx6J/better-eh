import type {
  ReadingLibrary,
  ReadingLibraryChange,
  ReadingLibraryRepository,
  OriginImageLoader,
  SearchHistoryEntry,
  SearchHistoryRepository,
  StorageAdapter,
  SyncDevice,
  SyncMutation,
  SyncRecord,
} from "@better-eh/core";
import { createImageCacheLoaders } from "./image-cache";
import { createSharedPageCache } from "./page-cache";
import { createSyncTransport } from "./transport";

const requestLimit = 100;

interface SyncStorageAdapter extends StorageAdapter {
  /**
   * 验证服务能接受当前配对码并返回可解密的同步响应。
   *
   * @return 连接验证完成的任务。
   */
  checkConnection(): Promise<void>;
}

function libraryMutations(change: ReadingLibraryChange, time: number, sourceDevice: SyncDevice): SyncMutation[] {
  switch (change.type) {
    case "visit":
      return [
        {
          type: "put-history",
          entry: { gallery: change.gallery, progress: change.progress, visitedAt: time, sourceDevice },
        },
      ];
    case "save-for-later":
      return [{ type: "put-later", entry: { gallery: change.gallery, savedAt: time, sourceDevice } }];
    case "save-many-for-later":
      return [...change.galleries]
        .reverse()
        .map((gallery) => ({ type: "put-later", entry: { gallery, savedAt: time, sourceDevice } }));
    case "remove-from-history":
      return [{ type: "delete-history", href: change.href }];
    case "remove-from-later":
      return [{ type: "delete-later", href: change.href }];
    case "remove-many": {
      const type = change.section === "history" ? "delete-history" : "delete-later";
      return change.hrefs.map((href) => ({ type, href }));
    }
  }
}

function readLibrary(history: Map<string, SyncRecord>, later: Map<string, SyncRecord>): ReadingLibrary {
  return {
    history: [...history.values()]
      .sort((a, b) => b.revision - a.revision)
      .flatMap(({ entry }) => (entry && "visitedAt" in entry ? [entry] : []))
      .sort((a, b) => b.visitedAt - a.visitedAt),
    later: [...later.values()]
      .sort((a, b) => b.revision - a.revision)
      .flatMap(({ entry }) => (entry && "savedAt" in entry ? [entry] : []))
      .sort((a, b) => b.savedAt - a.savedAt),
  };
}

function readSearch(search: Map<string, SyncRecord>): SearchHistoryEntry[] {
  const terms = [...search.values()].flatMap(({ key, entry, revision }) =>
    entry && "searchedAt" in entry ? [{ term: key, ...entry, revision }] : [],
  );
  return terms
    .sort((a, b) => b.searchedAt - a.searchedAt || b.revision - a.revision)
    .map(({ term, sourceDevice }) => ({ term, sourceDevice }));
}

/**
 * 让搜索历史和阅读库共用同一个远程连接及当前站点的游标。
 *
 * @param endpoint 同步接口的完整地址。
 * @param pairingCode 部署者分发给设备的配对码。
 * @param site 当前站点的域名。
 * @param loadOriginImage 从原站读取图片字节的方法。
 * @return 同步存储适配器及用于验证服务连接的方法。
 */
export function createSyncStorageAdapter(
  endpoint: string,
  pairingCode: string,
  site: string,
  loadOriginImage?: OriginImageLoader,
): SyncStorageAdapter {
  const requestSync = createSyncTransport(endpoint, pairingCode, site);
  const { userAgent, maxTouchPoints } = navigator;
  // 桌面版 User-Agent 的 iPad 仍支持多点触控。
  const mobile =
    /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);
  const sourceDevice = mobile ? "mobile" : "desktop";
  const records = {
    search: new Map<string, SyncRecord>(),
    history: new Map<string, SyncRecord>(),
    later: new Map<string, SyncRecord>(),
  };
  const searchListeners = new Set<(entries: SearchHistoryEntry[]) => void>();
  const libraryListeners = new Set<(library: ReadingLibrary) => void>();
  let cursor = 0;
  let queue = Promise.resolve();
  let pendingRead: Promise<void> | undefined;

  function applyRecords(updates: SyncRecord[]) {
    for (const record of updates) {
      const collection = records[record.collection];
      if (record.entry) {
        collection.set(record.key, record);
      } else if (record.collection === "search" && !record.key) {
        collection.clear();
      } else {
        collection.delete(record.key);
      }
    }
    if (updates.some(({ collection }) => collection === "search")) {
      const terms = readSearch(records.search);
      searchListeners.forEach((listen) => listen(terms));
    }
    if (updates.some(({ collection }) => collection !== "search")) {
      const library = readLibrary(records.history, records.later);
      libraryListeners.forEach((listen) => listen(library));
    }
  }

  async function exchange(mutations: SyncMutation[]) {
    const changes = mutations.map((mutation) => ({ ...mutation, id: crypto.randomUUID(), baseRevision: cursor }));
    let response = await requestSync(cursor, changes);
    const conflict = response.outcomes.some(({ status }) => status === "conflict");
    const updates = [...response.records];
    while (response.hasMore) {
      response = await requestSync(response.cursor, []);
      updates.push(...response.records);
    }
    cursor = response.cursor;
    applyRecords(updates);
    if (conflict) {
      throw new Error("记录已在其他设备修改，请重新操作。");
    }
  }

  function run(mutations: SyncMutation[] = []): Promise<void> {
    if (!mutations.length && pendingRead) {
      return pendingRead;
    }
    const result = queue.then(async () => {
      if (!mutations.length) {
        await exchange([]);
        return;
      }
      for (let offset = 0; offset < mutations.length; offset += requestLimit) {
        await exchange(mutations.slice(offset, offset + requestLimit));
      }
    });
    queue = result.catch(() => undefined);
    if (!mutations.length) {
      pendingRead = result.finally(() => {
        pendingRead = undefined;
      });
      return pendingRead;
    }
    return result;
  }

  const searchHistory: SearchHistoryRepository = {
    async read() {
      await run();
      return readSearch(records.search);
    },
    async remember(term, searchedAt) {
      await run([{ type: "put-search", term, searchedAt, sourceDevice }]);
      return readSearch(records.search);
    },
    async clear() {
      await run([{ type: "clear-search" }]);
      return readSearch(records.search);
    },
    subscribe(onChange) {
      searchListeners.add(onChange);
      return () => searchListeners.delete(onChange);
    },
  };
  const readingLibrary: ReadingLibraryRepository = {
    async read() {
      await run();
      return readLibrary(records.history, records.later);
    },
    async apply(change, changedAt = Date.now()) {
      await run(libraryMutations(change, changedAt, sourceDevice));
      return readLibrary(records.history, records.later);
    },
    subscribe(onChange) {
      libraryListeners.add(onChange);
      return () => libraryListeners.delete(onChange);
    },
  };
  return {
    searchHistory,
    readingLibrary,
    ...(loadOriginImage && createImageCacheLoaders(endpoint, pairingCode, loadOriginImage)),
    pageCache: createSharedPageCache(endpoint, pairingCode),
    async checkConnection(): Promise<void> {
      await requestSync(0, []);
    },
  };
}
