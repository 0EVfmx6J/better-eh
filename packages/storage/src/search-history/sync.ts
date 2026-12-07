import type { SearchHistoryEntry, SearchHistoryRepository } from "@better-eh/core";
import type { createSyncClient } from "../client";

/**
 * 读取和修改站点的同步搜索记录。
 *
 * @param client 当前站点共享的同步连接。
 * @return 搜索记录的同步仓库。
 */
export function createSyncedSearchHistory(client: ReturnType<typeof createSyncClient>): SearchHistoryRepository {
  function snapshot(): SearchHistoryEntry[] {
    const terms = [...client.records.search.values()].flatMap(({ key, entry, revision }) =>
      entry && "searchedAt" in entry ? [{ term: key, ...entry, revision }] : [],
    );
    return terms
      .sort((a, b) => b.searchedAt - a.searchedAt || b.revision - a.revision)
      .map(({ term, sourceDevice }) => ({ term, sourceDevice }));
  }
  return {
    async read() {
      await client.run();
      return snapshot();
    },
    async remember(term, searchedAt) {
      await client.run([{ type: "put-search", term, searchedAt, sourceDevice: client.sourceDevice }]);
      return snapshot();
    },
    async clear() {
      await client.run([{ type: "clear-search" }]);
      return snapshot();
    },
    subscribe(onChange) {
      return client.subscribe((changes) => {
        if (changes.some(({ collection }) => collection === "search")) {
          onChange(snapshot());
        }
      });
    },
  };
}
